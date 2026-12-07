"""推理网关：贯通 LLM Prefill/Decode 算力模型、分层 KVCacheStore 与联合可观测埋点."""

from __future__ import annotations

import os
import time
import uuid
from dataclasses import asdict
from typing import Any

from kvcache_dreamops.config import ComputeModelConfig
from kvcache_dreamops.kvstore.protocol import (
    CacheTier,
    KVRequestTraceSummary,
    compute_prefix_block_keys,
)
from kvcache_dreamops.kvstore.tiered_store import TieredKVCacheStore
from kvcache_dreamops.observability.otel_pipeline import OTelPipeline
from kvcache_dreamops.observability.trajectory_store import TrajectoryStore


class InferenceGateway:
    """模拟推理引擎接入 KVCacheStore 的全链路执行器."""

    def __init__(
        self,
        store: TieredKVCacheStore,
        compute_cfg: ComputeModelConfig,
        otel: OTelPipeline,
        trajectory: TrajectoryStore,
    ) -> None:
        self.store = store
        self.compute_cfg = compute_cfg
        self.otel = otel
        self.trajectory = trajectory
        self.recent_summaries: list[KVRequestTraceSummary] = []

    def _tokenize(self, text: str) -> list[str]:
        # 轻量可复现分词：保证相同前缀生成完全一致的 PrefixBlockKey 链
        raw = text.replace("\n", " ").split()
        if len(raw) < 32:
            # 补充确定性 padding 令牌以形成可观测的多 Block 前缀
            base = raw or ["system", "kvcache", "prompt"]
            tokens = list(base)
            while len(tokens) < 96:
                tokens.append(f"{base[len(tokens) % len(base)]}_{len(tokens)}")
            return tokens
        return raw

    def infer(
        self,
        prompt: str,
        *,
        output_tokens: int = 24,
        prefix_group: str = "shared-system-v1",
        turn: int | None = None,
        record_user_event: bool = True,
    ) -> KVRequestTraceSummary:
        req_id = f"req-{uuid.uuid4().hex[:8]}"
        req_turn = turn if turn is not None else self.trajectory.next_turn()
        tokens = self._tokenize(prompt)
        keys = compute_prefix_block_keys(
            tokens,
            block_size=self.store.cfg.block_size_tokens,
            prefix_group=prefix_group,
        )
        t_req_start_ms = time.time() * 1000.0
        t_req_perf = time.perf_counter()

        if record_user_event:
            self.trajectory.record(
                turn=req_turn,
                lane="input",
                badge="USER",
                summary=f"[{req_id}] {prompt[:96]} ({len(tokens)} prompt tokens, {len(keys)} KV blocks)",
                start_ms=t_req_start_ms,
                duration_ms=1.2,
                details={"request_id": req_id, "prefix_group": prefix_group, "prompt_tokens": len(tokens)},
            )

        with self.otel.tracer.start_as_current_span("inference.request") as root_span:
            trace_id = f"{root_span.get_span_context().trace_id:032x}"
            root_span.set_attribute("req.id", req_id)
            root_span.set_attribute("req.prompt_tokens", len(tokens))
            root_span.set_attribute("req.blocks", len(keys))

            # 1. KV Lookup + Load（真实分层访问）
            t_kv_start_ms = time.time() * 1000.0
            t_kv_perf = time.perf_counter()
            with self.otel.tracer.start_as_current_span("kvcache.load_prefix") as kv_span:
                load_results = self.store.load_kv(keys, trace_id=trace_id)
                kv_load_total_ms = (time.perf_counter() - t_kv_perf) * 1000.0

                tier_hits: dict[str, int] = {
                    CacheTier.HBM.value: 0,
                    CacheTier.DRAM.value: 0,
                    CacheTier.NVME.value: 0,
                    CacheTier.REMOTE.value: 0,
                    CacheTier.MISS.value: 0,
                }
                hit_blocks = 0
                fallback_blocks = 0
                fallback_reason: str | None = None
                lock_wait_ms = 0.0
                queue_wait_ms = 0.0
                transport_ms = 0.0
                node_breakdown: dict[str, dict[str, Any]] = {}

                for lr in load_results:
                    lock_wait_ms += lr.lock_wait_ms
                    queue_wait_ms += lr.queue_wait_ms
                    transport_ms += lr.transport_ms
                    if lr.node_id:
                        nb = node_breakdown.setdefault(
                            lr.node_id, {"blocks": 0, "errors": 0, "transport_ms": 0.0}
                        )
                        nb["blocks"] += 1
                        nb["transport_ms"] = round(nb["transport_ms"] + lr.transport_ms, 3)
                        if not lr.success:
                            nb["errors"] += 1

                    if lr.success:
                        hit_blocks += 1
                        tier_hits[lr.tier.value] += 1
                    else:
                        tier_hits[CacheTier.MISS.value] += 1
                        if lr.fallback_recompute:
                            fallback_blocks += 1
                            fallback_reason = lr.error

                kv_span.set_attribute("kv.hit_blocks", hit_blocks)
                kv_span.set_attribute("kv.total_blocks", len(keys))
                kv_span.set_attribute("kv.fallback_blocks", fallback_blocks)
                kv_span.set_attribute("kv.lock_wait_ms", round(lock_wait_ms, 3))
                kv_span.set_attribute("kv.queue_wait_ms", round(queue_wait_ms, 3))
                kv_span.set_attribute("kv.transport_ms", round(transport_ms, 3))

            # 2. Prefill 算力耗时建模（只对未命中 / 回退的 tokens 计算 Prefill）
            hit_tokens = min(len(tokens), hit_blocks * self.store.cfg.block_size_tokens)
            uncached_tokens = max(0, len(tokens) - hit_tokens)
            baseline_prefill_ms = (
                self.compute_cfg.prefill_base_ms + len(tokens) * self.compute_cfg.prefill_ms_per_token
            )
            prefill_compute_ms = (
                self.compute_cfg.prefill_base_ms * (0.35 if hit_blocks == len(keys) else 1.0)
                + uncached_tokens * self.compute_cfg.prefill_ms_per_token
            )
            # 轻度真实睡眠让时间线反映真实计算节奏（按 1/5 压缩以便压测高效，同时记录精确建模值）
            t_model_start_ms = time.time() * 1000.0
            with self.otel.tracer.start_as_current_span("llm.prefill") as pf_span:
                time.sleep(min(prefill_compute_ms / 5000.0, 0.05))
                pf_span.set_attribute("llm.uncached_tokens", uncached_tokens)
                pf_span.set_attribute("llm.prefill_ms", round(prefill_compute_ms, 3))

            # 3. 写入未命中的 KV Blocks（真实落盘/远端副本）
            missed_keys = [
                k for k, lr in zip(keys, load_results) if not lr.success
            ]
            t_store_start_ms = time.time() * 1000.0
            kv_store_ms = 0.0
            evicted_count = 0
            if missed_keys:
                with self.otel.tracer.start_as_current_span("kvstore.store_missed_blocks") as st_span:
                    t_st = time.perf_counter()
                    payloads = {
                        mk.block_hash: os.urandom(self.store.cfg.block_payload_bytes)
                        for mk in missed_keys
                    }
                    store_res = self.store.store_kv(missed_keys, payloads, trace_id=trace_id)
                    kv_store_ms = (time.perf_counter() - t_st) * 1000.0
                    evicted_count = sum(r.evicted_blocks for r in store_res)
                    st_span.set_attribute("kv.stored_blocks", len(missed_keys))
                    st_span.set_attribute("kv.evicted_blocks", evicted_count)

            # 4. Decode 算力建模
            decode_compute_ms = output_tokens * self.compute_cfg.decode_ms_per_token
            with self.otel.tracer.start_as_current_span("llm.decode") as dc_span:
                time.sleep(min(decode_compute_ms / 8000.0, 0.04))
                dc_span.set_attribute("llm.output_tokens", output_tokens)
                dc_span.set_attribute("llm.decode_ms", round(decode_compute_ms, 3))

            ttft_ms = kv_load_total_ms + prefill_compute_ms
            tpot_ms = decode_compute_ms / max(1, output_tokens)
            total_latency_ms = ttft_ms + decode_compute_ms
            # 缓存净收益：无缓存理论 Prefill - (KV 读取耗时 + 实际 Prefill)
            cache_net_gain_ms = baseline_prefill_ms - (kv_load_total_ms + prefill_compute_ms)
            hit_ratio = hit_blocks / max(1, len(keys))

            root_span.set_attribute("llm.ttft_ms", round(ttft_ms, 3))
            root_span.set_attribute("llm.tpot_ms", round(tpot_ms, 3))
            root_span.set_attribute("kv.hit_ratio", round(hit_ratio, 4))
            root_span.set_attribute("kv.cache_net_gain_ms", round(cache_net_gain_ms, 3))
            root_span.set_attribute("kv.fallback_blocks", fallback_blocks)

            # 决定主命中层级
            dominant_tier = CacheTier.MISS.value
            for tname in (CacheTier.REMOTE.value, CacheTier.NVME.value, CacheTier.DRAM.value, CacheTier.HBM.value):
                if tier_hits[tname] > 0:
                    dominant_tier = tname

            kv_status = "ok"
            if fallback_blocks > 0 or cache_net_gain_ms < -5.0:
                kv_status = "error"
            elif cache_net_gain_ms < 0 or lock_wait_ms > 15.0 or queue_wait_ms > 20.0:
                kv_status = "warn"

            # 写入 KVCache 泳道事件
            gain_label = (
                f"+{cache_net_gain_ms:.1f}ms 净收益"
                if cache_net_gain_ms >= 0
                else f"{cache_net_gain_ms:.1f}ms 负收益(读取拖慢TTFT!)"
            )
            self.trajectory.record(
                turn=req_turn,
                lane="kvcache",
                badge="KVCACHE",
                summary=(
                    f"Hit {hit_blocks}/{len(keys)} ({hit_ratio*100:.0f}%) [{dominant_tier}] · "
                    f"load={kv_load_total_ms:.1f}ms · {gain_label}"
                    + (f" · fallback={fallback_blocks}" if fallback_blocks else "")
                ),
                start_ms=t_kv_start_ms,
                duration_ms=kv_load_total_ms,
                status=kv_status,
                trace_id=trace_id,
                cache_net_gain_ms=cache_net_gain_ms,
                tier=dominant_tier,
                details={
                    "request_id": req_id,
                    "tier_hits": tier_hits,
                    "hit_ratio": round(hit_ratio, 4),
                    "baseline_prefill_ms": round(baseline_prefill_ms, 3),
                    "actual_prefill_ms": round(prefill_compute_ms, 3),
                    "kv_load_ms": round(kv_load_total_ms, 3),
                    "cache_net_gain_ms": round(cache_net_gain_ms, 3),
                    "fallback_blocks": fallback_blocks,
                    "fallback_reason": fallback_reason,
                },
            )

            # 写入 KVCacheStore 底层 I/O / 网络 / 锁争用泳道事件
            store_status = "error" if (fallback_blocks > 0 or self.store.circuit_breaker_open) else (
                "warn" if (lock_wait_ms > 10.0 or queue_wait_ms > 15.0 or transport_ms > 60.0) else "ok"
            )
            self.trajectory.record(
                turn=req_turn,
                lane="kvstore",
                badge="KVSTORE",
                summary=(
                    f"IO/Net lock={lock_wait_ms:.1f}ms · nvme_q={queue_wait_ms:.1f}ms · "
                    f"tcp={transport_ms:.1f}ms · store={kv_store_ms:.1f}ms · evict={evicted_count}"
                    + (" · CB=OPEN" if self.store.circuit_breaker_open else "")
                ),
                start_ms=t_store_start_ms if kv_store_ms > 0 else t_kv_start_ms,
                duration_ms=max(kv_store_ms, transport_ms + queue_wait_ms + lock_wait_ms),
                status=store_status,
                trace_id=trace_id,
                tier=dominant_tier,
                details={
                    "lock_wait_ms": round(lock_wait_ms, 3),
                    "queue_wait_ms": round(queue_wait_ms, 3),
                    "transport_ms": round(transport_ms, 3),
                    "kv_store_ms": round(kv_store_ms, 3),
                    "evicted_blocks": evicted_count,
                    "circuit_breaker_open": self.store.circuit_breaker_open,
                    "node_breakdown": node_breakdown,
                },
            )

            # 写入 Model 泳道事件（带 TTFT + Decode 分段，完全对齐 DSH ui-trajectory）
            self.trajectory.record(
                turn=req_turn,
                lane="model",
                badge="ASSISTANT",
                summary=(
                    f"Inference done · TTFT={ttft_ms:.1f}ms (KV {kv_load_total_ms:.1f}ms + Prefill {prefill_compute_ms:.1f}ms) · "
                    f"Decode={decode_compute_ms:.1f}ms ({tpot_ms:.1f}ms/tok)"
                ),
                start_ms=t_model_start_ms,
                duration_ms=ttft_ms + decode_compute_ms,
                status="error" if ttft_ms > 220.0 else ("warn" if ttft_ms > 120.0 else "ok"),
                trace_id=trace_id,
                ttft_ms=ttft_ms,
                decode_ms=decode_compute_ms,
                details={
                    "request_id": req_id,
                    "ttft_ms": round(ttft_ms, 3),
                    "tpot_ms": round(tpot_ms, 3),
                    "prefill_compute_ms": round(prefill_compute_ms, 3),
                    "decode_compute_ms": round(decode_compute_ms, 3),
                    "total_latency_ms": round(total_latency_ms, 3),
                },
            )

            summary = KVRequestTraceSummary(
                request_id=req_id,
                trace_id=trace_id,
                prompt_tokens=len(tokens),
                output_tokens=output_tokens,
                total_blocks=len(keys),
                hit_blocks=hit_blocks,
                hit_ratio=round(hit_ratio, 4),
                tier_hits=tier_hits,
                kv_lookup_ms=0.0,
                kv_load_ms=round(kv_load_total_ms, 3),
                kv_store_ms=round(kv_store_ms, 3),
                lock_wait_ms=round(lock_wait_ms, 3),
                queue_wait_ms=round(queue_wait_ms, 3),
                transport_ms=round(transport_ms, 3),
                prefill_compute_ms=round(prefill_compute_ms, 3),
                decode_compute_ms=round(decode_compute_ms, 3),
                ttft_ms=round(ttft_ms, 3),
                tpot_ms=round(tpot_ms, 3),
                total_latency_ms=round(total_latency_ms, 3),
                baseline_prefill_ms=round(baseline_prefill_ms, 3),
                cache_net_gain_ms=round(cache_net_gain_ms, 3),
                fallback_blocks=fallback_blocks,
                fallback_reason=fallback_reason,
                circuit_breaker_open=self.store.circuit_breaker_open,
                node_breakdown=node_breakdown,
            )
            self.recent_summaries.append(summary)
            if len(self.recent_summaries) > 200:
                self.recent_summaries = self.recent_summaries[-200:]
            _ = t_req_perf
            return summary

    def recent_metrics_summary(self, window: int = 20) -> dict[str, Any]:
        items = self.recent_summaries[-window:]
        if not items:
            return {"count": 0}
        ttfts = sorted(x.ttft_ms for x in items)
        gains = [x.cache_net_gain_ms for x in items]
        p99_idx = min(len(ttfts) - 1, int(len(ttfts) * 0.99))
        p50_idx = len(ttfts) // 2
        return {
            "count": len(items),
            "avg_ttft_ms": round(sum(ttfts) / len(ttfts), 2),
            "p50_ttft_ms": round(ttfts[p50_idx], 2),
            "p99_ttft_ms": round(ttfts[p99_idx], 2),
            "avg_hit_ratio": round(sum(x.hit_ratio for x in items) / len(items), 4),
            "avg_cache_net_gain_ms": round(sum(gains) / len(gains), 2),
            "negative_gain_requests": sum(1 for g in gains if g < 0),
            "total_fallback_blocks": sum(x.fallback_blocks for x in items),
            "recent": [asdict(x) for x in items[-10:]],
        }
