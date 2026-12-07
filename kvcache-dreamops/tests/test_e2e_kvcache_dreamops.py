"""端到端真实多进程集成测试：验证四级 OS I/O、OTel 开销基准、故障自愈与 Anthropic Dreaming 纠偏收敛."""

from __future__ import annotations

from pathlib import Path

import pytest

from kvcache_dreamops.api.server import RuntimeContext
from kvcache_dreamops.config import AppConfig, DreamMemoryConfig, StorageConfig
from kvcache_dreamops.kvstore.protocol import CacheTier
from kvcache_dreamops.observability.otel_pipeline import run_observability_overhead_benchmark


@pytest.fixture()
def ctx(tmp_path: Path):
    cfg = AppConfig(
        workspace_dir=Path("/Users/cppeng/sop/kvcache-dreamops"),
        storage=StorageConfig(
            nvme_dir=tmp_path / "nvme_blocks",
            remote_nodes=[("127.0.0.1", 19201), ("127.0.0.1", 19202)],
            remote_timeout_ms=160.0,
        ),
        memory=DreamMemoryConfig(root_dir=tmp_path / "memory"),
    )
    rt = RuntimeContext(cfg)
    rt.trajectory.transcript_dir = tmp_path / "transcripts"
    rt.trajectory.transcript_dir.mkdir(parents=True, exist_ok=True)
    rt.start_remote_nodes()
    try:
        yield rt
    finally:
        rt.stop_remote_nodes()


def test_real_four_tier_io_and_remote_tcp_processes(ctx: RuntimeContext):
    health = ctx.store.health_check()
    remotes = health["tiers"]["L4_REMOTE"]
    assert remotes["remote-kv-1"]["reachable"] is True
    assert remotes["remote-kv-2"]["reachable"] is True

    # 预热：写入全部四层（含本地 NVMe 磁盘文件与独立 TCP 进程）
    r1 = ctx.chaos.warmup_shared_prefix(rounds=1)[0]
    assert r1["total_blocks"] >= 4
    nvme_files = list(ctx.cfg.storage.nvme_dir.glob("*.kvbin"))
    assert len(nvme_files) >= 4

    # 强制清空 L1/L2/L3，验证真实穿透到 L4 Remote TCP 节点命中
    ctx.store.force_tier_demotion(CacheTier.REMOTE)
    burst = ctx.chaos.run_workload_burst(count=1, label="verify_remote_hit")
    req = burst["requests"][0]
    assert req["tier_hits"]["L4_REMOTE"] > 0
    assert req["hit_ratio"] > 0.5


def test_observability_overhead_benchmark():
    bench = run_observability_overhead_benchmark(iterations=120)
    assert bench["iterations"] == 120
    assert bench["tail_sampled_ringbuffer"]["spans_kept"] < bench["full_sampling"]["spans_kept"]
    assert bench["observability_off"]["p99_ms"] >= 0.0


def test_dream_comparison_experiment_correction_and_fast_path(ctx: RuntimeContext):
    res = ctx.copilot.run_dream_comparison_experiment("remote_slow_disk_negative_gain")
    comp = res["comparison"]

    # 1. Dreaming 成功对照 Layer 1 Transcript 纠偏了冷启动期间的错误 DRAM 假设笔记
    assert comp["false_notes_corrected_by_dreaming"] >= 1
    # 2. Dreaming 二遍扫描修复了缺失的 Wiki 断链（tiers/remediation_policy）
    assert comp["broken_wiki_links_repaired"] >= 1
    # 3. 命中 Dream Memory 后排查步数与 Token 显著下降
    assert comp["tool_steps_after"] < comp["tool_steps_before"]
    assert comp["tokens_after"] < comp["tokens_before"]
    # 4. Layer 4 MEMORY.md 严格满足 Anthropic <= 200 行 / 25 KB 预算
    inj = ctx.memory.get_injected_context()
    assert inj["within_budget"] is True
    assert "remote_slow_disk_negative_gain" in inj["content"]
    # 5. Trajectory 账本完整记录了 KVCACHE / KVSTORE / FAULT / DREAM 四类叠加事件
    traj = ctx.trajectory.list_events(limit=500)
    badges = {e["badge"] for e in traj["events"]}
    assert {"KVCACHE", "KVSTORE", "FAULT", "DREAM", "TOOL", "ASSISTANT"}.issubset(badges)


def test_timeout_fallback_storm_and_circuit_breaker(ctx: RuntimeContext):
    ctx.chaos.warmup_shared_prefix(rounds=1)
    ctx.chaos.inject_fault("remote_timeout_fallback_storm", auto_demote=True)
    burst = ctx.chaos.run_workload_burst(count=2, label="storm")
    assert burst["total_fallback_blocks"] > 0
    assert ctx.store.circuit_breaker_open is True

    diag = ctx.copilot.diagnose_and_heal(symptom="Timeout fallback storm", auto_remediate=True)
    assert diag["localized_fault"]["fault_type"] == "remote_timeout_fallback_storm"
    assert ctx.store.circuit_breaker_open is False
    assert ctx.store.remote_endpoints["remote-kv-1"].isolated is True
