"""对齐 DeepSeek Harness (ui-trajectory) 的 Append-only Trajectory 账本.

在 DSH 原生 Input / Model / Tools 三条泳道基础上，叠加：
- kvcache 泳道：Prefix 命中、分层加载、缓存净收益（负收益标红）
- kvstore 泳道：真实 DRAM/NVMe/TCP I/O、锁等待、排队延迟、故障注入与熔断恢复

同时将所有事件以 Append-only JSONL 落盘，作为 Anthropic 四层记忆的 Layer 1 (Transcripts)。
"""

from __future__ import annotations

import json
import threading
import time
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class TrajectoryEvent:
    event_id: str
    session_id: str
    turn: int
    lane: str           # input | model | tools | kvcache | kvstore
    badge: str          # USER | CONTEXT | ASSISTANT | TOOL | KVCACHE | KVSTORE | FAULT | DREAM
    summary: str
    start_ms: float     # Unix epoch ms
    duration_ms: float
    status: str = "ok"  # ok | warn | error
    trace_id: str | None = None
    # Model 泳道专用：对齐 DSH ui-trajectory 的 TTFT 与 Decode 分段展示
    ttft_ms: float | None = None
    decode_ms: float | None = None
    # KVCache 泳道专用：净收益与层级
    cache_net_gain_ms: float | None = None
    tier: str | None = None
    details: dict[str, Any] = field(default_factory=dict)


class TrajectoryStore:
    """线程安全的 Append-only 会话轨迹存储与 JSONL 持久化."""

    def __init__(self, transcript_dir: Path, session_id: str = "default-session") -> None:
        self.transcript_dir = transcript_dir
        self.transcript_dir.mkdir(parents=True, exist_ok=True)
        self.session_id = session_id
        self._lock = threading.Lock()
        self._events: list[TrajectoryEvent] = []
        self._turn_counter: int = 0
        self._load_existing()

    @property
    def transcript_path(self) -> Path:
        return self.transcript_dir / f"{self.session_id}.jsonl"

    def _load_existing(self) -> None:
        if not self.transcript_path.exists():
            return
        try:
            with open(self.transcript_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    data = json.loads(line)
                    ev = TrajectoryEvent(**data)
                    self._events.append(ev)
                    if ev.turn > self._turn_counter:
                        self._turn_counter = ev.turn
        except Exception:
            pass

    def next_turn(self) -> int:
        with self._lock:
            self._turn_counter += 1
            return self._turn_counter

    def current_turn(self) -> int:
        with self._lock:
            if self._turn_counter == 0:
                self._turn_counter = 1
            return self._turn_counter

    def record(
        self,
        *,
        turn: int,
        lane: str,
        badge: str,
        summary: str,
        start_ms: float | None = None,
        duration_ms: float = 0.0,
        status: str = "ok",
        trace_id: str | None = None,
        ttft_ms: float | None = None,
        decode_ms: float | None = None,
        cache_net_gain_ms: float | None = None,
        tier: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> TrajectoryEvent:
        now_ms = time.time() * 1000.0 if start_ms is None else start_ms
        ev = TrajectoryEvent(
            event_id=f"ev-{uuid.uuid4().hex[:10]}",
            session_id=self.session_id,
            turn=turn,
            lane=lane,
            badge=badge,
            summary=summary,
            start_ms=round(now_ms, 3),
            duration_ms=round(max(0.0, duration_ms), 3),
            status=status,
            trace_id=trace_id,
            ttft_ms=round(ttft_ms, 3) if ttft_ms is not None else None,
            decode_ms=round(decode_ms, 3) if decode_ms is not None else None,
            cache_net_gain_ms=round(cache_net_gain_ms, 3) if cache_net_gain_ms is not None else None,
            tier=tier,
            details=details or {},
        )
        with self._lock:
            self._events.append(ev)
            with open(self.transcript_path, "a", encoding="utf-8") as f:
                f.write(json.dumps(asdict(ev), ensure_ascii=False) + "\n")
        return ev

    def list_events(
        self,
        *,
        limit: int = 300,
        search: str | None = None,
        lane: str | None = None,
        start_ms_min: float | None = None,
        start_ms_max: float | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            evs = list(self._events)

        if lane:
            evs = [e for e in evs if e.lane == lane]
        if start_ms_min is not None:
            evs = [e for e in evs if (e.start_ms + e.duration_ms) >= start_ms_min]
        if start_ms_max is not None:
            evs = [e for e in evs if e.start_ms <= start_ms_max]
        if search:
            q = search.lower().strip()
            evs = [
                e
                for e in evs
                if q in e.summary.lower()
                or q in e.badge.lower()
                or q in e.lane.lower()
                or q in json.dumps(e.details, ensure_ascii=False).lower()
            ]

        total = len(evs)
        evs = evs[-limit:]
        min_ts = min((e.start_ms for e in evs), default=0.0)
        max_ts = max((e.start_ms + max(e.duration_ms, 1.0) for e in evs), default=0.0)

        return {
            "session_id": self.session_id,
            "total_events": total,
            "returned_events": len(evs),
            "turn_count": self._turn_counter,
            "time_range_ms": {"start": min_ts, "end": max_ts, "span": round(max(0.0, max_ts - min_ts), 3)},
            "events": [asdict(e) for e in evs],
        }

    def search_transcripts(self, query: str, limit: int = 30) -> list[dict[str, Any]]:
        """供 Anthropic Memory Layer 1 (Transcripts) 检索原始证据."""
        res = self.list_events(limit=limit, search=query)
        return res["events"]

    def clear_session(self) -> None:
        with self._lock:
            self._events.clear()
            self._turn_counter = 0
            self.transcript_path.unlink(missing_ok=True)
