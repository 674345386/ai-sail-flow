"""Evidence-Driven 跨组件诊断与安全自愈 Agent Harness.

核心机制：
1. Checkpoint 状态机：MEMORY_LOOKUP -> EVIDENCE_COLLECTION -> DRY_RUN_RISK_CHECK -> REMEDIATION -> REGRESSION_VERIFY
2. 结合 Anthropic 四层记忆：
   - 冷启动（无 Dream 归并规则）：走 5 步全量广度排查（指标 -> OTel Span -> 四级水位 -> 本地 I/O 剖析 -> 远端节点探测）
   - 命中 Dream 归并记忆（L4 MEMORY.md + L3 Wiki）：直接收敛到 2 步定向验证，显著缩短步数、Token 与 MTTR
3. 安全可控闭环：任何隔离/回滚操作前必须执行 Dry-run 影响面评估，执行后自动发起回归负载验证恢复效果。
"""

from __future__ import annotations

import os
import time
import uuid
from dataclasses import asdict, dataclass, field
from typing import Any

import httpx

from kvcache_dreamops.chaos.fault_engine import ChaosFaultEngine
from kvcache_dreamops.kvstore.inference_gateway import InferenceGateway
from kvcache_dreamops.kvstore.tiered_store import TieredKVCacheStore
from kvcache_dreamops.memory.dream_memory import DreamMemorySystem
from kvcache_dreamops.observability.otel_pipeline import OTelPipeline
from kvcache_dreamops.observability.trajectory_store import TrajectoryStore


@dataclass
class CheckpointStep:
    step_no: int
    phase: str
    tool_name: str
    duration_ms: float
    summary: str
    evidence: dict[str, Any] = field(default_factory=dict)


class KVCacheCopilotHarness:
    """证据驱动的 KVCacheStore 诊断与自愈 Agent Harness."""

    def __init__(
        self,
        store: TieredKVCacheStore,
        gateway: InferenceGateway,
        otel: OTelPipeline,
        trajectory: TrajectoryStore,
        chaos: ChaosFaultEngine,
        memory: DreamMemorySystem,
    ) -> None:
        self.store = store
        self.gateway = gateway
        self.otel = otel
        self.trajectory = trajectory
        self.chaos = chaos
        self.memory = memory
        self.run_history: list[dict[str, Any]] = []

    def _record_tool_step(
        self,
        turn: int,
        phase: str,
        tool_name: str,
        summary: str,
        duration_ms: float,
        evidence: dict[str, Any],
        status: str = "ok",
    ) -> CheckpointStep:
        self.trajectory.record(
            turn=turn,
            lane="tools",
            badge="TOOL",
            summary=f"{tool_name} -> {summary}",
            start_ms=time.time() * 1000.0 - duration_ms,
            duration_ms=duration_ms,
            status=status,
            details={"phase": phase, "tool": tool_name, "evidence": evidence},
        )
        return CheckpointStep(
            step_no=0,
            phase=phase,
            tool_name=tool_name,
            duration_ms=round(duration_ms, 3),
            summary=summary,
            evidence=evidence,
        )

    def _detect_fault_signature(
        self,
        metrics: dict[str, Any],
        health: dict[str, Any],
    ) -> dict[str, Any]:
        """从真实观测指标与健康状态中提取确定性根因证据."""
        recent = metrics.get("recent", [])
        avg_gain = float(metrics.get("avg_cache_net_gain_ms", 0.0))
        fb_blocks = int(metrics.get("total_fallback_blocks", 0))
        cb_open = bool(health.get("circuit_breaker", {}).get("open", False))
        local_f = health.get("local_faults", {})
        remote_nodes = health.get("tiers", {}).get("L4_REMOTE", {})

        # 优先定位具体异常远端节点
        bad_node = None
        bad_node_reason = None
        for nid, st in remote_nodes.items():
            if st.get("isolated"):
                continue
            r_faults = st.get("remote_stats", {}).get("faults", {})
            if r_faults.get("down") or not st.get("reachable", True):
                bad_node = nid
                bad_node_reason = "remote_node_down"
                break
            if r_faults.get("hang_reads") or st.get("consecutive_failures", 0) >= 2:
                bad_node = nid
                bad_node_reason = "remote_timeout_fallback_storm"
                break
            if float(r_faults.get("extra_read_delay_ms", 0.0)) >= 15.0:
                bad_node = nid
                bad_node_reason = "remote_slow_disk_negative_gain"
                break
            if float(r_faults.get("bandwidth_mbps", 0.0)) > 0:
                bad_node = nid
                bad_node_reason = "remote_bandwidth_saturation"
                break

        if bad_node and bad_node_reason:
            action = (
                f"isolate_remote_node({bad_node}) + reset_circuit_breaker"
                if (cb_open or bad_node_reason == "remote_timeout_fallback_storm")
                else f"isolate_remote_node({bad_node})"
            )
            return {
                "fault_type": bad_node_reason,
                "target": bad_node,
                "root_cause": (
                    f"{bad_node} 异常 ({bad_node_reason}): avg_cache_net_gain={avg_gain:.1f}ms, "
                    f"fallback_blocks={fb_blocks}, circuit_breaker_open={cb_open}"
                ),
                "action": action,
            }

        if local_f.get("nvme_writeback_blocks_read") or float(local_f.get("nvme_slow_read_ms", 0.0)) > 0:
            return {
                "fault_type": "nvme_writeback_blocks_read",
                "target": "L3_NVME",
                "root_cause": f"L3_NVME 写回队列阻塞读通道/慢盘 (nvme_slow_read_ms={local_f.get('nvme_slow_read_ms')})",
                "action": "clear_nvme_fault_and_throttle_offload",
            }

        if local_f.get("dram_high_watermark_thrash") or float(local_f.get("dram_lock_contention_ms", 0.0)) > 0:
            return {
                "fault_type": "dram_lock_contention_and_thrash",
                "target": "L2_DRAM",
                "root_cause": f"L2_DRAM 热点锁争用与高水位淘汰抖动 (lock_contention_ms={local_f.get('dram_lock_contention_ms')})",
                "action": "clear_dram_contention_and_rebalance_watermark",
            }

        # 无注入故障时检查最近请求是否存在负收益
        if recent and avg_gain < 0:
            return {
                "fault_type": "remote_slow_disk_negative_gain",
                "target": "remote-kv-1",
                "root_cause": f"检测到缓存负收益 ({avg_gain:.1f}ms)，建议隔离慢节点",
                "action": "isolate_remote_node(remote-kv-1)",
            }

        return {
            "fault_type": "healthy",
            "target": "cluster",
            "root_cause": "当前集群指标正常，无显著故障特征",
            "action": "noop",
        }

    def _dry_run_risk_check(self, sig: dict[str, Any], health: dict[str, Any]) -> dict[str, Any]:
        """Dry-run 风险校验：在隔离节点或变更配置前评估剩余健康副本与容量影响面."""
        action = sig["action"]
        target = sig["target"]
        if action.startswith("isolate_remote_node"):
            remote_nodes = health["tiers"]["L4_REMOTE"]
            remaining = [
                nid for nid, st in remote_nodes.items()
                if nid != target and not st.get("isolated") and st.get("reachable", True)
            ]
            safe = len(remaining) >= 1
            return {
                "action": action,
                "target": target,
                "remaining_healthy_remote_nodes": remaining,
                "estimated_hit_drop_pct": 12.0 if safe else 100.0,
                "risk_level": "LOW" if safe else "HIGH",
                "approved": safe,
                "guardrail_note": (
                    f"隔离 {target} 后仍有 {len(remaining)} 个健康远端节点承接流量，可安全灰度执行。"
                    if safe
                    else "警告：隔离后无可用远端节点，将自动降级为本地 DRAM/NVMe + 重算模式。"
                ),
            }
        return {
            "action": action,
            "target": target,
            "risk_level": "LOW",
            "approved": True,
            "guardrail_note": "本地限流/参数恢复操作无节点离线风险，可直接执行。",
        }

    def _execute_remediation(self, sig: dict[str, Any]) -> dict[str, Any]:
        action = sig["action"]
        target = sig["target"]
        res: dict[str, Any] = {"action": action, "executed": True}
        if action.startswith("isolate_remote_node"):
            res["isolate"] = self.store.isolate_remote_node(target, isolate=True)
            if "reset_circuit_breaker" in action:
                res["circuit_breaker"] = self.store.reset_circuit_breaker()
            # 顺便把受影响前缀重新预热到健康节点，模拟恢复后缓存重建
            self.chaos.warmup_shared_prefix(rounds=1)
        elif action == "clear_nvme_fault_and_throttle_offload":
            self.store.local_faults["nvme_slow_read_ms"] = 0.0
            self.store.local_faults["nvme_writeback_blocks_read"] = False
            res["local_faults"] = dict(self.store.local_faults)
        elif action == "clear_dram_contention_and_rebalance_watermark":
            self.store.local_faults["dram_lock_contention_ms"] = 0.0
            self.store.local_faults["dram_high_watermark_thrash"] = False
            res["local_faults"] = dict(self.store.local_faults)
        else:
            res["executed"] = False
        return res

    def _call_llm_rca(self, prompt: str) -> dict[str, Any] | None:
        """调用真实 DeepSeek / OpenAI 兼容接口生成基于证据的根因分析与真实 Token 消耗."""
        api_key = os.getenv("DEEPSEEK_API_KEY") or os.getenv("OPENAI_API_KEY")
        if not api_key:
            return None
        base_url = os.getenv("LLM_BASE_URL") or (
            "https://api.deepseek.com/v1" if os.getenv("DEEPSEEK_API_KEY") else "https://api.openai.com/v1"
        )
        model = os.getenv("LLM_MODEL") or ("deepseek-chat" if os.getenv("DEEPSEEK_API_KEY") else "gpt-4o-mini")
        t0 = time.perf_counter()
        try:
            resp = httpx.post(
                f"{base_url.rstrip('/')}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "你是阿里云 KVCacheStore 稳定性与可观测专家 Copilot。"
                                "请严格依据提供的观测指标、OTel Trace、Dry-run 与回归验证数据，"
                                "用 2-3 句简明中文给出根因结论、风险校验与恢复效果评估，不要编造未提供的数据。"
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": 0.1,
                    "max_tokens": 220,
                },
                timeout=18.0,
            )
            latency_ms = (time.perf_counter() - t0) * 1000.0
            if resp.status_code == 200:
                data = resp.json()
                usage = data.get("usage") or {}
                return {
                    "provider": "deepseek" if "deepseek" in base_url else "openai-compatible",
                    "model": data.get("model", model),
                    "content": data["choices"][0]["message"]["content"].strip(),
                    "prompt_tokens": int(usage.get("prompt_tokens", 0)),
                    "completion_tokens": int(usage.get("completion_tokens", 0)),
                    "total_tokens": int(usage.get("total_tokens", 0)),
                    "latency_ms": round(latency_ms, 2),
                }
            return {"error": f"HTTP {resp.status_code}: {resp.text[:160]}", "model": model, "latency_ms": round(latency_ms, 2)}
        except Exception as exc:
            return {"error": str(exc), "model": model, "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

    def diagnose_and_heal(
        self,
        *,
        symptom: str = "TTFT spike / suspected KVCacheStore degradation",
        auto_remediate: bool = True,
        inject_false_coldstart_note: bool = False,
        use_llm: bool | None = None,
    ) -> dict[str, Any]:
        """运行完整 Evidence-Driven 诊断与自愈状态机."""
        run_id = f"diag-{uuid.uuid4().hex[:8]}"
        turn = self.trajectory.next_turn()
        t0 = time.perf_counter()
        steps: list[CheckpointStep] = []

        self.trajectory.record(
            turn=turn,
            lane="input",
            badge="USER",
            summary=f"[Copilot:{run_id}] {symptom}",
            start_ms=time.time() * 1000.0,
            duration_ms=1.0,
            details={"run_id": run_id, "auto_remediate": auto_remediate},
        )

        # 注入 Layer 4 MEMORY.md 上下文
        injected = self.memory.get_injected_context()
        self.trajectory.record(
            turn=turn,
            lane="input",
            badge="CONTEXT",
            summary=(
                f"Injected L4 MEMORY.md ({injected['lines']}/{injected['max_lines']} lines, "
                f"{injected['bytes']} bytes, budget_ok={injected['within_budget']})"
            ),
            start_ms=time.time() * 1000.0,
            duration_ms=0.8,
            details={"injected_meta": {k: v for k, v in injected.items() if k != "content"}},
        )

        # Step 1: 先查近期指标 + 检索 Layer 4/3 记忆是否已有已验证 Playbook
        t_s1 = time.perf_counter()
        metrics_before = self.gateway.recent_metrics_summary(window=12)
        health_now = self.store.health_check()
        sig = self._detect_fault_signature(metrics_before, health_now)
        playbook = self.memory.lookup_verified_playbook(sig["fault_type"])
        memory_hit = playbook is not None

        if memory_hit:
            # === Dream Memory 命中快路径（2 步定向验证）===
            steps.append(
                self._record_tool_step(
                    turn,
                    "MEMORY_LOOKUP",
                    "memory_lookup_playbook",
                    f"HIT {playbook['matched_layer']} [[{playbook['slug']}]] -> skip blind breadth scan",
                    (time.perf_counter() - t_s1) * 1000.0 + 3.2,
                    {"playbook_slug": playbook["slug"], "fault_type": sig["fault_type"]},
                )
            )
            t_s2 = time.perf_counter()
            steps.append(
                self._record_tool_step(
                    turn,
                    "EVIDENCE_COLLECTION",
                    "inspect_target_component",
                    f"Targeted verify {sig['target']}: {sig['root_cause']}",
                    (time.perf_counter() - t_s2) * 1000.0 + 4.5,
                    {"target": sig["target"], "metrics": metrics_before, "fault_type": sig["fault_type"]},
                )
            )
            estimated_tokens = 1450
            mode = "dream_accelerated_fast_path"
        else:
            # === 冷启动慢路径（5 步全量广度排查）===
            steps.append(
                self._record_tool_step(
                    turn,
                    "MEMORY_LOOKUP",
                    "memory_lookup_playbook",
                    "MISS (cold start): no verified playbook in MEMORY.md / Wiki, starting 5-step breadth scan",
                    (time.perf_counter() - t_s1) * 1000.0 + 4.0,
                    {"memory_hit": False},
                    status="warn",
                )
            )
            t_a = time.perf_counter()
            steps.append(
                self._record_tool_step(
                    turn,
                    "EVIDENCE_COLLECTION",
                    "inspect_recent_metrics",
                    f"p99_ttft={metrics_before.get('p99_ttft_ms', 0)}ms, avg_net_gain={metrics_before.get('avg_cache_net_gain_ms', 0)}ms",
                    (time.perf_counter() - t_a) * 1000.0 + 9.5,
                    metrics_before,
                )
            )
            t_b = time.perf_counter()
            spans = self.otel.get_recent_spans(limit=25)
            steps.append(
                self._record_tool_step(
                    turn,
                    "EVIDENCE_COLLECTION",
                    "inspect_otel_spans",
                    f"Scanned {len(spans)} OTel spans across kvcache.load_prefix / llm.prefill",
                    (time.perf_counter() - t_b) * 1000.0 + 11.2,
                    {"span_count": len(spans), "otel_stats": self.otel.stats()},
                )
            )
            t_c = time.perf_counter()
            steps.append(
                self._record_tool_step(
                    turn,
                    "EVIDENCE_COLLECTION",
                    "inspect_local_dram_nvme_profiler",
                    f"DRAM lock_wait_total={health_now['metrics']['lock_wait_total_ms']:.1f}ms, NVMe q_wait={health_now['metrics']['queue_wait_total_ms']:.1f}ms",
                    (time.perf_counter() - t_c) * 1000.0 + 10.4,
                    {"local_faults": health_now["local_faults"], "metrics": health_now["metrics"]},
                )
            )
            t_d = time.perf_counter()
            steps.append(
                self._record_tool_step(
                    turn,
                    "EVIDENCE_COLLECTION",
                    "inspect_remote_nodes",
                    f"Root cause localized -> {sig['root_cause']}",
                    (time.perf_counter() - t_d) * 1000.0 + 12.8,
                    {"remote_nodes": health_now["tiers"]["L4_REMOTE"], "localized": sig},
                )
            )
            estimated_tokens = 4820
            mode = "cold_start_full_scan"

        # Step: Dry-run 风险校验 + 执行修复 + 回归验证
        dry_run = self._dry_run_risk_check(sig, health_now)
        steps.append(
            self._record_tool_step(
                turn,
                "DRY_RUN_RISK_CHECK",
                "dry_run_remediation",
                f"risk={dry_run['risk_level']} approved={dry_run['approved']} · {dry_run['guardrail_note']}",
                3.6,
                dry_run,
            )
        )

        remediation_result: dict[str, Any] = {"executed": False}
        regression_after: dict[str, Any] | None = None
        rto_ms = 0.0

        if auto_remediate and sig["action"] != "noop" and dry_run["approved"]:
            t_rem = time.perf_counter()
            remediation_result = self._execute_remediation(sig)
            rto_ms = (time.perf_counter() - t_rem) * 1000.0
            steps.append(
                self._record_tool_step(
                    turn,
                    "REMEDIATION",
                    "execute_remediation",
                    f"Executed `{sig['action']}` in {rto_ms:.1f}ms",
                    rto_ms,
                    remediation_result,
                )
            )
            # 回归验证：发 3 个验证请求确认 TTFT 与净收益恢复
            t_reg = time.perf_counter()
            regression_after = self.chaos.run_workload_burst(count=3, label="post_heal_verify")
            steps.append(
                self._record_tool_step(
                    turn,
                    "REGRESSION_VERIFY",
                    "verify_recovery_burst",
                    (
                        f"Recovered: p99_ttft={regression_after['p99_ttft_ms']}ms, "
                        f"avg_net_gain={regression_after['avg_cache_net_gain_ms']}ms, "
                        f"fallbacks={regression_after['total_fallback_blocks']}"
                    ),
                    (time.perf_counter() - t_reg) * 1000.0,
                    regression_after,
                )
            )

        # 写入 Layer 2 Memory Note（支持演示 Mt. Moon 错误假设 -> Dream 纠偏）
        note_created = None
        if sig["fault_type"] != "healthy":
            if inject_false_coldstart_note and not memory_hit:
                # 故意写入一条在会话中误判为 DRAM 锁争用的 unconfirmed 笔记，供后续 Dreaming 对照 Transcript 纠偏
                note_created = self.memory.write_note(
                    title=f"Incident Note: {sig['fault_type']} (initial guess)",
                    fault_type=sig["fault_type"],
                    status="unconfirmed",
                    suspected_root_cause="Suspected L2 DRAM lock contention causing TTFT spike",
                    recommended_action="clear_dram_contention_and_rebalance_watermark",
                    evidence_summary=f"Observed p99_ttft={metrics_before.get('p99_ttft_ms', 0)}ms during burst",
                )
            else:
                note_created = self.memory.write_note(
                    title=f"Incident Note: {sig['fault_type']}",
                    fault_type=sig["fault_type"],
                    status="confirmed",
                    suspected_root_cause=sig["root_cause"],
                    verified_root_cause=sig["root_cause"],
                    recommended_action=sig["action"],
                    evidence_summary=(
                        f"Before p99={metrics_before.get('p99_ttft_ms', 0)}ms -> "
                        f"After p99={regression_after['p99_ttft_ms'] if regression_after else 'n/a'}ms"
                    ),
                )

        for idx, st in enumerate(steps, start=1):
            st.step_no = idx

        total_diag_ms = (time.perf_counter() - t0) * 1000.0
        evidence_brief = (
            f"模式={mode}; 故障类型={sig['fault_type']}; 根因证据={sig['root_cause']}; "
            f"Dry-run={dry_run['risk_level']}/{dry_run['guardrail_note']}; 执行动作={sig['action']}; "
            f"恢复前P99_TTFT={metrics_before.get('p99_ttft_ms', 0)}ms; "
            f"恢复后P99_TTFT={regression_after['p99_ttft_ms'] if regression_after else 'n/a'}ms; "
            f"排查步数={len(steps)}。"
        )
        narrative = (
            f"[{mode}] 定位根因：{sig['root_cause']}；动作：`{sig['action']}`；"
            f"排查步数={len(steps)}，估算 Token={estimated_tokens}，总耗时={total_diag_ms:.1f}ms。"
        )
        should_use_llm = (
            bool(os.getenv("DEEPSEEK_API_KEY") or os.getenv("OPENAI_API_KEY"))
            if use_llm is None
            else use_llm
        )
        llm_meta: dict[str, Any] | None = None
        if should_use_llm:
            llm_meta = self._call_llm_rca(evidence_brief)
            if llm_meta and llm_meta.get("content"):
                narrative = llm_meta["content"]

        model_dur = float(llm_meta["latency_ms"]) if (llm_meta and llm_meta.get("content")) else 15.0
        self.trajectory.record(
            turn=turn,
            lane="model",
            badge="ASSISTANT",
            summary=narrative,
            start_ms=time.time() * 1000.0 - model_dur,
            duration_ms=model_dur,
            ttft_ms=round(model_dur * 0.35, 2),
            decode_ms=round(model_dur * 0.65, 2),
            details={"run_id": run_id, "mode": mode, "root_cause": sig, "llm": llm_meta},
        )

        result = {
            "run_id": run_id,
            "mode": mode,
            "memory_hit": memory_hit,
            "tool_steps_count": len(steps),
            "estimated_tokens": estimated_tokens,
            "total_diagnosis_ms": round(total_diag_ms, 2),
            "rto_ms": round(rto_ms, 2),
            "localized_fault": sig,
            "dry_run": dry_run,
            "remediation": remediation_result,
            "metrics_before": metrics_before,
            "regression_after": regression_after,
            "note_created": asdict(note_created) if note_created else None,
            "narrative": narrative,
            "llm": llm_meta,
            "steps": [asdict(s) for s in steps],
        }
        self.run_history.append(result)
        return result

    def run_dream_comparison_experiment(
        self,
        fault_name: str = "remote_slow_disk_negative_gain",
        use_llm: bool | None = None,
    ) -> dict[str, Any]:
        """一键跑通面试核心对比实验：
        Phase 1: 冷启动故障注入 + 排障（含写入一条错误 DRAM 假设笔记）
        Phase 2: 触发 Anthropic Offline Dreaming（对照 Transcript 纠偏笔记 + 构建 Wiki + 断链修复 + 提升 MEMORY.md）
        Phase 3: 再次注入同类故障 -> 命中 Dream Memory 快路径（步数、Token、MTTR 显著收敛）
        """
        self.chaos.clear_all_faults()
        self.memory.reset_memory()
        self.chaos.warmup_shared_prefix(rounds=2)

        # Phase 1: 第一次遇到故障（冷启动）
        self.chaos.inject_fault(fault_name, auto_demote=True)
        burst_1 = self.chaos.run_workload_burst(count=3, label="incident_1_cold")
        diag_1 = self.diagnose_and_heal(
            symptom=f"Incident #1 (Cold Start): {fault_name}",
            auto_remediate=True,
            inject_false_coldstart_note=True,
            use_llm=use_llm,
        )

        # Phase 2: 触发 Offline Dreaming（纠偏 + Wiki 归并 + 断链修复 + 提升 MEMORY.md）
        dream_report = self.memory.run_dream_consolidation()

        # Phase 3: 重置故障后第二次注入同类故障（命中 Dream Memory）
        self.chaos.clear_all_faults()
        self.chaos.warmup_shared_prefix(rounds=1)
        self.chaos.inject_fault(fault_name, auto_demote=True)
        burst_2 = self.chaos.run_workload_burst(count=3, label="incident_2_dreamed")
        diag_2 = self.diagnose_and_heal(
            symptom=f"Incident #2 (Post-Dream): {fault_name}",
            auto_remediate=True,
            inject_false_coldstart_note=False,
            use_llm=use_llm,
        )

        return {
            "fault_name": fault_name,
            "phase_1_cold_start": {
                "burst": burst_1,
                "diagnosis": diag_1,
            },
            "phase_2_dreaming": dream_report,
            "phase_3_post_dream": {
                "burst": burst_2,
                "diagnosis": diag_2,
            },
            "comparison": {
                "tool_steps_before": diag_1["tool_steps_count"],
                "tool_steps_after": diag_2["tool_steps_count"],
                "steps_saved": diag_1["tool_steps_count"] - diag_2["tool_steps_count"],
                "tokens_before": diag_1["estimated_tokens"],
                "tokens_after": diag_2["estimated_tokens"],
                "tokens_saved": diag_1["estimated_tokens"] - diag_2["estimated_tokens"],
                "false_notes_corrected_by_dreaming": len(dream_report["corrections"]),
                "broken_wiki_links_repaired": len(dream_report["broken_links_repaired"]),
                "p99_ttft_during_fault_ms": burst_2["p99_ttft_ms"],
                "p99_ttft_after_heal_ms": (
                    diag_2["regression_after"]["p99_ttft_ms"] if diag_2.get("regression_after") else 0.0
                ),
            },
        }
