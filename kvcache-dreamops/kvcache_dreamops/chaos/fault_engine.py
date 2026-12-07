"""面向 KVCacheStore 的 6 类真实故障注入、典型 LLM 负载回放与稳定性验证引擎."""

from __future__ import annotations

import time
from dataclasses import asdict
from typing import Any

from kvcache_dreamops.kvstore.inference_gateway import InferenceGateway
from kvcache_dreamops.kvstore.protocol import CacheTier
from kvcache_dreamops.kvstore.tiered_store import TieredKVCacheStore
from kvcache_dreamops.observability.trajectory_store import TrajectoryStore


SHARED_SYSTEM_PREFIX = (
    "You are Alibaba Cloud KVCacheStore inference copilot analyzing distributed tiered prefix cache "
    "latency across HBM DRAM NVMe and remote TCP KV store nodes with OpenTelemetry span correlation "
    "and automatic circuit breaking for production LLM serving stability "
    "monitor prefill compute time decode token latency block hash prefix reuse eviction watermark "
    "async disk offload queue depth mutex lock contention network transport throughput and fallback "
    "recompute ratio across multi tenant inference gateways and distributed storage shards "
    "enforce safe dry run impact validation canary isolation and post recovery regression benchmarks "
)

FAULT_CATALOG: dict[str, dict[str, Any]] = {
    "remote_slow_disk_negative_gain": {
        "title": "远端节点慢盘引发缓存负收益 (Negative Cache Gain)",
        "target_component": "L4_REMOTE:remote-kv-1",
        "description": "remote-kv-1 读延迟飙升(+42ms/block)且高层被驱逐穿透到远端，导致 Prefix 命中率高但 TTFT 劣化、缓存净收益为负。",
        "recommended_remediation": "isolate_remote_node(remote-kv-1)",
    },
    "remote_bandwidth_saturation": {
        "title": "远端传输带宽打满导致读取拖尾",
        "target_component": "L4_REMOTE:remote-kv-2",
        "description": "remote-kv-2 带宽被限速至 4 Mbps，多 Block 连续 TCP 传输耗时激增。",
        "recommended_remediation": "isolate_remote_node(remote-kv-2)",
    },
    "remote_timeout_fallback_storm": {
        "title": "远端读超时引发回退重算雪崩与熔断",
        "target_component": "L4_REMOTE:remote-kv-1",
        "description": "remote-kv-1 读请求挂起超时，触发连续 Fallback 本地重算并打开熔断器。",
        "recommended_remediation": "isolate_remote_node(remote-kv-1) + reset_circuit_breaker",
    },
    "remote_node_down": {
        "title": "远端存储节点宕机失联",
        "target_component": "L4_REMOTE:remote-kv-2",
        "description": "remote-kv-2 不可用，路由到该分片的 KV 加载全部失败回退。",
        "recommended_remediation": "isolate_remote_node(remote-kv-2)",
    },
    "nvme_writeback_blocks_read": {
        "title": "本地 NVMe 慢盘与异步写回阻塞读队列",
        "target_component": "L3_NVME",
        "description": "异步 Offload 刷盘占满 NVMe I/O 队列且磁盘读取变慢，nvme_q 排队耗时显著上升。",
        "recommended_remediation": "clear_nvme_fault_and_throttle_offload",
    },
    "dram_lock_contention_and_thrash": {
        "title": "DRAM 热点前缀锁争用与高水位淘汰抖动",
        "target_component": "L2_DRAM",
        "description": "高并发热点前缀导致 DRAM 互斥锁争用显著增加，同时高水位触发频繁淘汰回源。",
        "recommended_remediation": "clear_dram_contention_and_rebalance_watermark",
    },
}


class ChaosFaultEngine:
    """支持受控故障注入、负载回放与恢复前/中/后指标对比."""

    def __init__(
        self,
        store: TieredKVCacheStore,
        gateway: InferenceGateway,
        trajectory: TrajectoryStore,
    ) -> None:
        self.store = store
        self.gateway = gateway
        self.trajectory = trajectory
        self.active_faults: list[str] = []

    def list_catalog(self) -> dict[str, Any]:
        return {"catalog": FAULT_CATALOG, "active_faults": list(self.active_faults)}

    def warmup_shared_prefix(self, rounds: int = 2) -> list[dict[str, Any]]:
        """预热共享长前缀，使 KV Blocks 落入四级存储（含 L4 远端进程）."""
        results = []
        for i in range(rounds):
            prompt = f"{SHARED_SYSTEM_PREFIX} warmup_turn_{i} inspect cluster health and prefix cache hit ratio"
            s = self.gateway.infer(prompt, output_tokens=16, prefix_group="shared-prod-v1")
            results.append(asdict(s))
        return results

    def inject_fault(self, fault_name: str, *, auto_demote: bool = True) -> dict[str, Any]:
        if fault_name not in FAULT_CATALOG:
            raise ValueError(f"unknown fault: {fault_name}")

        turn = self.trajectory.next_turn()
        t_start = time.time() * 1000.0
        detail: dict[str, Any] = {"fault_name": fault_name, "meta": FAULT_CATALOG[fault_name]}

        if fault_name == "remote_slow_disk_negative_gain":
            detail["remote_resp"] = self.store.set_remote_fault(
                "remote-kv-1", {"extra_read_delay_ms": 42.0}
            )
            if auto_demote:
                detail["demoted"] = self.store.force_tier_demotion(CacheTier.REMOTE)
        elif fault_name == "remote_bandwidth_saturation":
            detail["remote_resp"] = self.store.set_remote_fault(
                "remote-kv-2", {"bandwidth_mbps": 4.0}
            )
            if auto_demote:
                detail["demoted"] = self.store.force_tier_demotion(CacheTier.REMOTE)
        elif fault_name == "remote_timeout_fallback_storm":
            detail["remote_resp"] = self.store.set_remote_fault(
                "remote-kv-1", {"hang_reads": True}
            )
            if auto_demote:
                detail["demoted"] = self.store.force_tier_demotion(CacheTier.REMOTE)
        elif fault_name == "remote_node_down":
            detail["remote_resp"] = self.store.set_remote_fault(
                "remote-kv-2", {"down": True}
            )
            if auto_demote:
                detail["demoted"] = self.store.force_tier_demotion(CacheTier.REMOTE)
        elif fault_name == "nvme_writeback_blocks_read":
            self.store.local_faults["nvme_slow_read_ms"] = 22.0
            self.store.local_faults["nvme_writeback_blocks_read"] = True
            if auto_demote:
                detail["demoted"] = self.store.force_tier_demotion(CacheTier.NVME)
        elif fault_name == "dram_lock_contention_and_thrash":
            self.store.local_faults["dram_lock_contention_ms"] = 14.0
            self.store.local_faults["dram_high_watermark_thrash"] = True
            if auto_demote:
                detail["demoted"] = self.store.force_tier_demotion(CacheTier.DRAM)

        if fault_name not in self.active_faults:
            self.active_faults.append(fault_name)

        self.trajectory.record(
            turn=turn,
            lane="kvstore",
            badge="FAULT",
            summary=f"Injected fault [{fault_name}]: {FAULT_CATALOG[fault_name]['title']}",
            start_ms=t_start,
            duration_ms=2.5,
            status="error",
            details=detail,
        )
        return detail

    def clear_all_faults(self) -> dict[str, Any]:
        turn = self.trajectory.next_turn()
        t_start = time.time() * 1000.0
        res = self.store.clear_all_faults()
        self.active_faults.clear()
        self.trajectory.record(
            turn=turn,
            lane="kvstore",
            badge="KVSTORE",
            summary="Cleared all injected faults & restored healthy cluster topology",
            start_ms=t_start,
            duration_ms=2.0,
            status="ok",
            details=res,
        )
        return res

    def run_workload_burst(self, count: int = 4, label: str = "burst") -> dict[str, Any]:
        """发送一组共享前缀请求，用于复现故障或验证恢复效果."""
        summaries = []
        for i in range(count):
            prompt = f"{SHARED_SYSTEM_PREFIX} {label}_query_{i} analyze p99 ttft and cache block efficiency"
            s = self.gateway.infer(prompt, output_tokens=16, prefix_group="shared-prod-v1")
            summaries.append(asdict(s))

        ttfts = sorted(x["ttft_ms"] for x in summaries)
        avg_gain = round(sum(x["cache_net_gain_ms"] for x in summaries) / max(1, len(summaries)), 2)
        avg_hit = round(sum(x["hit_ratio"] for x in summaries) / max(1, len(summaries)), 4)
        total_fb = sum(x["fallback_blocks"] for x in summaries)
        return {
            "label": label,
            "count": len(summaries),
            "p50_ttft_ms": ttfts[len(ttfts) // 2] if ttfts else 0.0,
            "p99_ttft_ms": ttfts[-1] if ttfts else 0.0,
            "avg_hit_ratio": avg_hit,
            "avg_cache_net_gain_ms": avg_gain,
            "total_fallback_blocks": total_fb,
            "requests": summaries,
        }
