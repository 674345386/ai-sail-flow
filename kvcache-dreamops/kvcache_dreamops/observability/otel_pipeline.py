"""低开销 OpenTelemetry 可观测管道：RingBuffer 批采集 + 动态尾部采样 + 开销基准测试."""

from __future__ import annotations

import random
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, TracerProvider
from opentelemetry.sdk.trace.export import SpanExporter, SpanExportResult, SimpleSpanProcessor

from kvcache_dreamops.config import ObservabilityConfig


@dataclass
class SpanRecord:
    trace_id: str
    span_id: str
    parent_span_id: str | None
    name: str
    start_ns: int
    end_ns: int
    duration_ms: float
    attributes: dict[str, Any] = field(default_factory=dict)
    status: str = "OK"


class RingBufferSpanExporter(SpanExporter):
    """低开销无阻塞环形缓冲 Span 导出器（支持动态尾部采样过滤）."""

    def __init__(self, config: ObservabilityConfig) -> None:
        self.cfg = config
        self._lock = threading.Lock()
        self._buffer: deque[SpanRecord] = deque(maxlen=config.ring_buffer_capacity)
        self.total_received: int = 0
        self.total_kept: int = 0
        self.total_dropped_by_sampling: int = 0

    def _should_keep(self, span: ReadableSpan, dur_ms: float) -> bool:
        if self.cfg.force_sample_all_in_demo:
            return True
        attrs = dict(span.attributes or {})
        # 动态尾部采样：慢请求、错误、缓存负收益或故障事件 100% 保留
        if dur_ms >= self.cfg.tail_sample_latency_ms:
            return True
        if attrs.get("kv.fallback_blocks", 0) > 0:
            return True
        if float(attrs.get("kv.cache_net_gain_ms", 0.0)) < 0.0:
            return True
        if attrs.get("fault.active"):
            return True
        return random.random() < self.cfg.baseline_sample_rate

    def export(self, spans: Any) -> SpanExportResult:
        if not self.cfg.enabled or not self.cfg.otel_export_enabled:
            return SpanExportResult.SUCCESS

        batch: list[SpanRecord] = []
        for s in spans:
            self.total_received += 1
            dur_ms = (s.end_time - s.start_time) / 1_000_000.0 if (s.end_time and s.start_time) else 0.0
            if not self._should_keep(s, dur_ms):
                self.total_dropped_by_sampling += 1
                continue
            ctx = s.get_span_context()
            parent = s.parent.span_id if s.parent else None
            batch.append(
                SpanRecord(
                    trace_id=f"{ctx.trace_id:032x}",
                    span_id=f"{ctx.span_id:016x}",
                    parent_span_id=f"{parent:016x}" if parent else None,
                    name=s.name,
                    start_ns=s.start_time or 0,
                    end_ns=s.end_time or 0,
                    duration_ms=round(dur_ms, 3),
                    attributes=dict(s.attributes or {}),
                    status=str(s.status.status_code.name if s.status else "OK"),
                )
            )
            self.total_kept += 1

        if batch:
            with self._lock:
                self._buffer.extend(batch)
        return SpanExportResult.SUCCESS

    def shutdown(self) -> None:
        return None

    def get_recent_spans(self, limit: int = 120, trace_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._buffer)
        if trace_id:
            items = [x for x in items if x.trace_id == trace_id]
        items = items[-limit:]
        return [
            {
                "trace_id": x.trace_id,
                "span_id": x.span_id,
                "parent_span_id": x.parent_span_id,
                "name": x.name,
                "start_ms": round(x.start_ns / 1_000_000.0, 3),
                "duration_ms": x.duration_ms,
                "attributes": x.attributes,
                "status": x.status,
            }
            for x in items
        ]

    def stats(self) -> dict[str, Any]:
        with self._lock:
            buffered = len(self._buffer)
        keep_ratio = round(self.total_kept / max(1, self.total_received), 4)
        return {
            "enabled": self.cfg.enabled,
            "buffered_spans": buffered,
            "capacity": self.cfg.ring_buffer_capacity,
            "total_received": self.total_received,
            "total_kept": self.total_kept,
            "total_dropped_by_sampling": self.total_dropped_by_sampling,
            "effective_sample_rate": keep_ratio,
            "tail_sample_latency_ms": self.cfg.tail_sample_latency_ms,
            "baseline_sample_rate": self.cfg.baseline_sample_rate,
        }


class OTelPipeline:
    """统一管理 OpenTelemetry TracerProvider 与环形导出器."""

    def __init__(self, config: ObservabilityConfig) -> None:
        self.cfg = config
        self.exporter = RingBufferSpanExporter(config)
        self.provider = TracerProvider(
            resource=Resource.create({"service.name": "kvcache-dreamops"})
        )
        self.provider.add_span_processor(SimpleSpanProcessor(self.exporter))
        self.tracer = self.provider.get_tracer("kvcache.dreamops", "0.1.0")

    def get_recent_spans(self, limit: int = 120, trace_id: str | None = None) -> list[dict[str, Any]]:
        return self.exporter.get_recent_spans(limit=limit, trace_id=trace_id)

    def stats(self) -> dict[str, Any]:
        return self.exporter.stats()


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = (len(s) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(s) - 1)
    if f == c:
        return round(s[f], 4)
    return round(s[f] + (s[c] - s[f]) * (k - f), 4)


def run_observability_overhead_benchmark(iterations: int = 400) -> dict[str, Any]:
    """受控实验：量化对比 关闭观测 vs 低开销尾部采样 vs 全量观测 的延迟开销."""

    def _simulated_fast_kv_op() -> None:
        # 模拟一次 0.25ms 左右的快速 DRAM Block 哈希查找与拷贝
        buf = bytearray(8192)
        buf[0] = 42
        _ = bytes(buf)

    # 1. Baseline: Observability OFF
    off_lat: list[float] = []
    for _ in range(iterations):
        t0 = time.perf_counter()
        _simulated_fast_kv_op()
        off_lat.append((time.perf_counter() - t0) * 1000.0)

    # 2. Tail-sampled low-overhead OTel (25% baseline + 100% tail)
    cfg_tail = ObservabilityConfig(
        enabled=True,
        otel_export_enabled=True,
        baseline_sample_rate=0.25,
        tail_sample_latency_ms=80.0,
        force_sample_all_in_demo=False,
    )
    pipe_tail = OTelPipeline(cfg_tail)
    tail_lat: list[float] = []
    for i in range(iterations):
        t0 = time.perf_counter()
        with pipe_tail.tracer.start_as_current_span("kv.lookup") as sp:
            sp.set_attribute("kv.req_idx", i)
            _simulated_fast_kv_op()
        tail_lat.append((time.perf_counter() - t0) * 1000.0)

    # 3. Full 100% OTel sampling
    cfg_full = ObservabilityConfig(
        enabled=True,
        otel_export_enabled=True,
        baseline_sample_rate=1.0,
        force_sample_all_in_demo=True,
    )
    pipe_full = OTelPipeline(cfg_full)
    full_lat: list[float] = []
    for i in range(iterations):
        t0 = time.perf_counter()
        with pipe_full.tracer.start_as_current_span("kv.lookup") as sp:
            sp.set_attribute("kv.req_idx", i)
            _simulated_fast_kv_op()
        full_lat.append((time.perf_counter() - t0) * 1000.0)

    p50_off, p99_off = percentile(off_lat, 50), percentile(off_lat, 99)
    p50_tail, p99_tail = percentile(tail_lat, 50), percentile(tail_lat, 99)
    p50_full, p99_full = percentile(full_lat, 50), percentile(full_lat, 99)

    return {
        "iterations": iterations,
        "observability_off": {"p50_ms": p50_off, "p99_ms": p99_off},
        "tail_sampled_ringbuffer": {
            "p50_ms": p50_tail,
            "p99_ms": p99_tail,
            "added_p50_ms": round(max(0.0, p50_tail - p50_off), 4),
            "added_p99_ms": round(max(0.0, p99_tail - p99_off), 4),
            "spans_kept": pipe_tail.exporter.total_kept,
            "spans_dropped": pipe_tail.exporter.total_dropped_by_sampling,
        },
        "full_sampling": {
            "p50_ms": p50_full,
            "p99_ms": p99_full,
            "added_p50_ms": round(max(0.0, p50_full - p50_off), 4),
            "added_p99_ms": round(max(0.0, p99_full - p99_off), 4),
            "spans_kept": pipe_full.exporter.total_kept,
        },
    }
