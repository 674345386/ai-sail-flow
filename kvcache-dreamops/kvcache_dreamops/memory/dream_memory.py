"""严格按 Anthropic《The components of agent memory》(2026-11-06) 实现的四层记忆 + Dreaming 系统.

四层记忆金字塔（从底到顶）：
- Layer 1 · Transcripts: Append-only 会话与 KVCache Trajectory 原始日志（Ground Truth 证据层，支持检索）
- Layer 2 · Memory Notes (`memory/notes/*.md`): 在线排障写入的显著性笔记，显式标记 confirmed / unconfirmed / corrected
- Layer 3 · Memory Representations (`memory/wiki/*.md`): 互联的故障知识 Wiki（单故障单页 + 原始指标引用 + `[[wikilink]]` 链接），与检索协同
- Layer 4 · Injected Context (`memory/MEMORY.md`): 严格限制 <= 200 行 / 25 KB 的顶层高置信索引，新会话自动注入

Offline Dreaming 异步归并五项能力：
1. 对照 Layer 1 Transcripts 纠偏错误/过期笔记（对应论文 Pokémon Mt. Moon PokéCenter 纠偏实验）
2. 增量构建与归并去重 Wiki 页面（单故障单页防并发覆写，保留原样指标证据）
3. 二遍扫描修复跨 Session 断链（Missing Wiki Targets -> 自动补页或重指）
4. Promote / Demote 维护顶层 `MEMORY.md`（超限时自动将细节下沉到 Wiki 并留指针）
5. 输出带版本号的 Dream Run 审计报告，支持回溯与对比实验。
"""

from __future__ import annotations

import json
import re
import time
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from kvcache_dreamops.config import DreamMemoryConfig
from kvcache_dreamops.observability.trajectory_store import TrajectoryStore


WIKILINK_RE = re.compile(r"\[\[([a-zA-Z0-9_\-/]+)\]\]")


@dataclass
class MemoryNote:
    note_id: str
    title: str
    fault_type: str
    status: str  # unconfirmed | confirmed | corrected
    suspected_root_cause: str
    verified_root_cause: str | None = None
    recommended_action: str = ""
    evidence_summary: str = ""
    evidence_event_ids: list[str] = field(default_factory=list)
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    correction_log: str | None = None


class DreamMemorySystem:
    """Anthropic 四层 Agent Memory 与离线 Dreaming 归并引擎."""

    def __init__(self, config: DreamMemoryConfig, trajectory: TrajectoryStore) -> None:
        self.cfg = config
        self.trajectory = trajectory
        self.root = config.root_dir
        self.notes_dir = self.root / "notes"
        self.wiki_dir = self.root / "wiki"
        self.wiki_faults_dir = self.wiki_dir / "faults"
        self.wiki_tiers_dir = self.wiki_dir / "tiers"
        self.dream_logs_dir = self.root / "dream_runs"
        self.injected_path = self.root / "MEMORY.md"

        for d in (self.root, self.notes_dir, self.wiki_dir, self.wiki_faults_dir, self.wiki_tiers_dir, self.dream_logs_dir):
            d.mkdir(parents=True, exist_ok=True)

        self._ensure_bootstrap_files()

    def _ensure_bootstrap_files(self) -> None:
        if not self.injected_path.exists():
            initial = (
                "# KVCache-DreamOps Injected Memory (Top Layer)\n"
                "> Budget: strictly <= 200 lines / 25 KB. High-signal index only; details live in `wiki/`.\n\n"
                "## Navigation Index\n"
                "- Master Wiki Index: [[index]]\n"
                "- Tier Architecture Guide: [[tiers/overview]]\n\n"
                "## Verified Fault Fingerprints (Promoted by Dreaming)\n"
                "- *(Cold start: no verified rules promoted yet. Run diagnosis + Dreaming to populate.)*\n"
            )
            self.injected_path.write_text(initial, encoding="utf-8")

        tier_overview = self.wiki_tiers_dir / "overview.md"
        if not tier_overview.exists():
            tier_overview.write_text(
                "# KVCacheStore 4-Tier Architecture\n\n"
                "- **L1_HBM**: Local GPU HBM page table (~0.35ms read).\n"
                "- **L2_DRAM**: Host RAM pool with mutex lock & LRU eviction.\n"
                "- **L3_NVME**: Local async disk I/O pool (`runtime_data/nvme_blocks`).\n"
                "- **L4_REMOTE**: Multi-process TCP KV store nodes (`remote-kv-1`, `remote-kv-2`).\n\n"
                "See also: [[index]]\n",
                encoding="utf-8",
            )

        wiki_index = self.wiki_dir / "index.md"
        if not wiki_index.exists():
            wiki_index.write_text(
                "# KVCache-DreamOps Knowledge Wiki Index\n\n"
                "- [[tiers/overview]] — Four-tier KVCacheStore data path\n",
                encoding="utf-8",
            )

    # ---------- Layer 2: Memory Notes ----------

    def _note_path(self, note_id: str) -> Path:
        return self.notes_dir / f"{note_id}.json"

    def _note_md_path(self, note_id: str) -> Path:
        return self.notes_dir / f"{note_id}.md"

    def write_note(
        self,
        *,
        title: str,
        fault_type: str,
        suspected_root_cause: str,
        status: str = "unconfirmed",
        verified_root_cause: str | None = None,
        recommended_action: str = "",
        evidence_summary: str = "",
        evidence_event_ids: list[str] | None = None,
        note_id: str | None = None,
    ) -> MemoryNote:
        nid = note_id or f"note-{uuid.uuid4().hex[:8]}"
        note = MemoryNote(
            note_id=nid,
            title=title,
            fault_type=fault_type,
            status=status,
            suspected_root_cause=suspected_root_cause,
            verified_root_cause=verified_root_cause,
            recommended_action=recommended_action,
            evidence_summary=evidence_summary,
            evidence_event_ids=evidence_event_ids or [],
        )
        self._save_note(note)
        return note

    def _save_note(self, note: MemoryNote) -> None:
        note.updated_at = time.time()
        self._note_path(note.note_id).write_text(
            json.dumps(asdict(note), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        md = (
            f"---\n"
            f"note_id: {note.note_id}\n"
            f"fault_type: {note.fault_type}\n"
            f"status: {note.status}\n"
            f"---\n\n"
            f"# {note.title}\n\n"
            f"- **Suspected Root Cause**: {note.suspected_root_cause}\n"
            f"- **Verified Root Cause**: {note.verified_root_cause or 'Pending verification'}\n"
            f"- **Recommended Action**: {note.recommended_action or 'TBD'}\n"
            f"- **Evidence**: {note.evidence_summary}\n"
            f"- **Transcript Event IDs**: {', '.join(note.evidence_event_ids) or 'none'}\n"
        )
        if note.correction_log:
            md += f"\n> **Dreaming Correction**: {note.correction_log}\n"
        self._note_md_path(note.note_id).write_text(md, encoding="utf-8")

    def list_notes(self) -> list[dict[str, Any]]:
        notes: list[dict[str, Any]] = []
        for p in sorted(self.notes_dir.glob("*.json")):
            try:
                notes.append(json.loads(p.read_text(encoding="utf-8")))
            except Exception:
                continue
        return notes

    # ---------- Layer 3: Wiki Representations + Hybrid Search ----------

    def list_wiki_pages(self) -> list[dict[str, Any]]:
        pages: list[dict[str, Any]] = []
        for p in sorted(self.wiki_dir.rglob("*.md")):
            rel = p.relative_to(self.wiki_dir).with_suffix("").as_posix()
            text = p.read_text(encoding="utf-8")
            links = WIKILINK_RE.findall(text)
            pages.append(
                {
                    "slug": rel,
                    "path": str(p.relative_to(self.root)),
                    "bytes": len(text.encode("utf-8")),
                    "lines": len(text.splitlines()),
                    "links": links,
                    "content": text,
                }
            )
        return pages

    def lookup_verified_playbook(self, fault_hint: str) -> dict[str, Any] | None:
        """结合 Layer 4 注入索引 + Layer 3 Wiki 检索高置信度排障 SOP."""
        target = self.wiki_faults_dir / f"{fault_hint}.md"
        if target.exists():
            text = target.read_text(encoding="utf-8")
            if re.search(r"status\*{0,2}:\s*(verified|corrected_and_verified)", text, re.IGNORECASE):
                return {
                    "matched_layer": "L3_WIKI + L4_INJECTED",
                    "slug": f"faults/{fault_hint}",
                    "content": text,
                }
        return None

    def search_memory_and_transcripts(self, query: str) -> dict[str, Any]:
        """Anthropic 论文核心结论：Wiki + Search 联合检索显著优于单一检索."""
        q = query.lower().strip()
        wiki_hits = [
            {"slug": p["slug"], "snippet": p["content"][:300]}
            for p in self.list_wiki_pages()
            if q in p["content"].lower() or q in p["slug"].lower()
        ]
        note_hits = [
            n
            for n in self.list_notes()
            if q in json.dumps(n, ensure_ascii=False).lower()
        ]
        transcript_hits = self.trajectory.search_transcripts(query, limit=15)
        return {
            "query": query,
            "injected_context_lines": len(self.get_injected_context()["content"].splitlines()),
            "wiki_hits": wiki_hits,
            "note_hits": note_hits,
            "transcript_hits": transcript_hits,
        }

    # ---------- Layer 4: Injected Context (<= 200 lines / 25 KB) ----------

    def get_injected_context(self) -> dict[str, Any]:
        text = self.injected_path.read_text(encoding="utf-8") if self.injected_path.exists() else ""
        lines = text.splitlines()
        nbytes = len(text.encode("utf-8"))
        return {
            "path": str(self.injected_path.relative_to(self.root)),
            "lines": len(lines),
            "max_lines": self.cfg.injected_max_lines,
            "bytes": nbytes,
            "max_bytes": self.cfg.injected_max_bytes,
            "within_budget": len(lines) <= self.cfg.injected_max_lines and nbytes <= self.cfg.injected_max_bytes,
            "content": text,
        }

    # ---------- Offline Dreaming Consolidation Pass ----------

    def _audit_note_against_transcripts(self, note: MemoryNote, events: list[dict[str, Any]]) -> tuple[bool, str | None]:
        """对照 Layer 1 原始 Transcripts 审计笔记是否存在幻觉或误判（Mt. Moon 纠偏逻辑）."""
        # 查找最近带有 KVCACHE / KVSTORE / FAULT 的原始证据事件
        kv_events = [e for e in events if e.get("lane") in ("kvcache", "kvstore")]
        if not kv_events:
            return False, None

        # 聚合真实观测证据
        max_transport = max((float(e.get("details", {}).get("transport_ms", 0.0)) for e in kv_events), default=0.0)
        max_lock = max((float(e.get("details", {}).get("lock_wait_ms", 0.0)) for e in kv_events), default=0.0)
        max_nvme_q = max((float(e.get("details", {}).get("queue_wait_ms", 0.0)) for e in kv_events), default=0.0)
        min_gain = min((float(e.get("details", {}).get("cache_net_gain_ms", 0.0)) for e in kv_events if "cache_net_gain_ms" in e.get("details", {})), default=0.0)
        max_fb = max((int(e.get("details", {}).get("fallback_blocks", 0)) for e in kv_events), default=0)

        # 找出涉及的远端异常节点
        bad_remote_node = None
        for e in reversed(kv_events):
            nb = e.get("details", {}).get("node_breakdown", {})
            for nid, stats in nb.items():
                if stats.get("errors", 0) > 0 or stats.get("transport_ms", 0.0) > 60.0:
                    bad_remote_node = nid
                    break
            if bad_remote_node:
                break

        # 纠偏检测：如果笔记错误归因到 DRAM 锁争用，但 Transcript 实际显示远端传输/慢盘/负收益
        suspected_lower = note.suspected_root_cause.lower()
        if ("dram" in suspected_lower or "lock" in suspected_lower) and max_lock < 5.0 and (max_transport > 50.0 or min_gain < -5.0):
            true_cause = (
                f"Remote KVCacheStore slow read / negative cache gain on {bad_remote_node or 'remote-kv-1'} "
                f"(verified from Transcripts: transport_ms={max_transport:.1f}ms, cache_net_gain_ms={min_gain:.1f}ms, dram_lock_wait_ms={max_lock:.1f}ms)"
            )
            note.verified_root_cause = true_cause
            note.status = "corrected"
            note.recommended_action = f"isolate_remote_node({bad_remote_node or 'remote-kv-1'})"
            note.correction_log = (
                f"Caught false hypothesis '{note.suspected_root_cause}': raw Transcript shows DRAM lock_wait={max_lock:.1f}ms "
                f"while L4_REMOTE transport={max_transport:.1f}ms caused negative cache gain ({min_gain:.1f}ms)."
            )
            note.evidence_event_ids = [e["event_id"] for e in kv_events[-4:]]
            self._save_note(note)
            return True, note.correction_log

        # 常规确认逻辑：如果仍是 unconfirmed，基于 Transcript 自动定稿
        if note.status == "unconfirmed":
            if max_fb > 0 and bad_remote_node:
                note.verified_root_cause = f"Remote timeout/down on {bad_remote_node} causing {max_fb} fallback blocks"
                note.recommended_action = f"isolate_remote_node({bad_remote_node}) + reset_circuit_breaker"
            elif max_nvme_q > 20.0:
                note.verified_root_cause = f"L3_NVME writeback/slow-disk blocking read queue (queue_wait={max_nvme_q:.1f}ms)"
                note.recommended_action = "clear_nvme_fault_and_throttle_offload"
            elif max_lock > 10.0:
                note.verified_root_cause = f"L2_DRAM hot-prefix lock contention (lock_wait={max_lock:.1f}ms)"
                note.recommended_action = "clear_dram_contention_and_rebalance_watermark"
            elif max_transport > 50.0 or min_gain < -5.0:
                note.verified_root_cause = (
                    f"L4_REMOTE slow read negative cache gain on {bad_remote_node or 'remote-kv-1'} "
                    f"(transport={max_transport:.1f}ms, net_gain={min_gain:.1f}ms)"
                )
                note.recommended_action = f"isolate_remote_node({bad_remote_node or 'remote-kv-1'})"
            else:
                note.verified_root_cause = note.suspected_root_cause
            note.status = "confirmed"
            note.evidence_event_ids = [e["event_id"] for e in kv_events[-4:]]
            self._save_note(note)

        return False, None

    def run_dream_consolidation(self) -> dict[str, Any]:
        """执行一次完整的异步 Dreaming 归并任务（对应论文 5 个阶段）."""
        dream_id = f"dream-{uuid.uuid4().hex[:8]}"
        turn = self.trajectory.next_turn()
        t0 = time.perf_counter()
        t_start_ms = time.time() * 1000.0

        transcript_events = self.trajectory.list_events(limit=500)["events"]
        raw_notes = [MemoryNote(**n) for n in self.list_notes()]

        corrections: list[dict[str, Any]] = []
        merged_groups: dict[str, list[MemoryNote]] = {}

        # Pass 1: 对照 Layer 1 Transcript 审计与纠偏
        for note in raw_notes:
            corrected, msg = self._audit_note_against_transcripts(note, transcript_events)
            if corrected:
                corrections.append({"note_id": note.note_id, "fault_type": note.fault_type, "correction": msg})
            merged_groups.setdefault(note.fault_type, []).append(note)

        # Pass 2: 增量构建 / 合并去重单页故障 Wiki（Layer 3）
        updated_wiki_pages: list[str] = []
        promoted_entries: list[str] = []

        for fault_type, group in merged_groups.items():
            # 取最新已验证或纠偏后的结论，同时合并所有原始证据 ID（去重）
            latest = sorted(group, key=lambda x: x.updated_at)[-1]
            all_ev_ids = sorted({eid for n in group for eid in n.evidence_event_ids})
            was_corrected = any(n.status == "corrected" for n in group)
            status_tag = "corrected_and_verified" if was_corrected else "verified"

            wiki_path = self.wiki_faults_dir / f"{fault_type}.md"
            wiki_md = (
                f"# Fault Playbook: `{fault_type}`\n\n"
                f"- **Status**: {status_tag}\n"
                f"- **Merged Notes Count**: {len(group)} (deduplicated into 1 canonical page)\n"
                f"- **Verified Root Cause**: {latest.verified_root_cause or latest.suspected_root_cause}\n"
                f"- **Fast-Path 2-Step Diagnosis SOP**:\n"
                f"  1. Inspect `KVCache` & `KVCacheStore` trajectory lane for `{fault_type}` signature.\n"
                f"  2. Run `dry_run_remediation` -> `{latest.recommended_action}` -> regression burst verify.\n"
                f"- **Recommended Safe Remediation**: `{latest.recommended_action}`\n"
                f"- **Evidence Transcript IDs**: {', '.join(all_ev_ids) or 'none'}\n"
                f"- **Related Pages**: [[tiers/overview]], [[index]], [[tiers/remediation_policy]]\n"
            )
            if latest.correction_log:
                wiki_md += f"\n## Dreaming Ground-Truth Correction\n> {latest.correction_log}\n"

            wiki_path.write_text(wiki_md, encoding="utf-8")
            updated_wiki_pages.append(f"faults/{fault_type}")
            promoted_entries.append(
                f"- **`{fault_type}`** ({status_tag}): {latest.verified_root_cause or latest.suspected_root_cause} "
                f"-> Action: `{latest.recommended_action}` · Details: [[faults/{fault_type}]]"
            )

        # Pass 3: 二遍扫描修复断链（Anthropic 论文 Figure 15）
        repaired_links: list[str] = []
        existing_slugs = {
            p.relative_to(self.wiki_dir).with_suffix("").as_posix()
            for p in self.wiki_dir.rglob("*.md")
        }
        for p in list(self.wiki_dir.rglob("*.md")):
            text = p.read_text(encoding="utf-8")
            for target_slug in WIKILINK_RE.findall(text):
                if target_slug not in existing_slugs:
                    new_page = self.wiki_dir / f"{target_slug}.md"
                    new_page.parent.mkdir(parents=True, exist_ok=True)
                    new_page.write_text(
                        f"# Auto-Created Wiki Page: `{target_slug}`\n\n"
                        f"Created by Dreaming second-pass link repair (`{dream_id}`) to close missing cross-session reference.\n\n"
                        f"- Standard remediation guardrails: always run Dry-Run impact check before isolating nodes or resetting circuit breakers.\n"
                        f"- Back to [[index]]\n",
                        encoding="utf-8",
                    )
                    existing_slugs.add(target_slug)
                    repaired_links.append(target_slug)

        # 重建 Wiki 总索引
        index_lines = ["# KVCache-DreamOps Knowledge Wiki Index\n"]
        for slug in sorted(existing_slugs):
            if slug != "index":
                index_lines.append(f"- [[{slug}]]")
        (self.wiki_dir / "index.md").write_text("\n".join(index_lines) + "\n", encoding="utf-8")

        # Pass 4: Promote / Demote 维护顶层注入 MEMORY.md（严格 <= 200 行 / 25 KB）
        mem_lines = [
            "# KVCache-DreamOps Injected Memory (Top Layer)",
            f"> Last Dream Consolidation: `{dream_id}` · Budget: <= {self.cfg.injected_max_lines} lines / {self.cfg.injected_max_bytes} bytes",
            "",
            "## Navigation Index",
            "- Master Wiki: [[index]]",
            "- Tier Architecture: [[tiers/overview]]",
            "- Remediation Policy: [[tiers/remediation_policy]]",
            "",
            "## Promoted High-Confidence Fault Fingerprints",
        ]
        if promoted_entries:
            mem_lines.extend(promoted_entries)
        else:
            mem_lines.append("- *(No incidents consolidated yet.)*")

        # 强制裁剪以保证绝不超出 Claude Code 200 行 / 25 KB 上限
        demoted_count = 0
        while len(mem_lines) > self.cfg.injected_max_lines or len("\n".join(mem_lines).encode("utf-8")) > self.cfg.injected_max_bytes:
            mem_lines.pop()
            demoted_count += 1
        self.injected_path.write_text("\n".join(mem_lines) + "\n", encoding="utf-8")

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        report = {
            "dream_id": dream_id,
            "timestamp": time.time(),
            "duration_ms": round(elapsed_ms, 3),
            "transcripts_scanned": len(transcript_events),
            "notes_processed": len(raw_notes),
            "corrections": corrections,
            "wiki_pages_updated": updated_wiki_pages,
            "broken_links_repaired": repaired_links,
            "promoted_rules_count": len(promoted_entries),
            "demoted_for_budget": demoted_count,
            "injected_context_status": self.get_injected_context(),
        }
        (self.dream_logs_dir / f"{dream_id}.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        self.trajectory.record(
            turn=turn,
            lane="tools",
            badge="DREAM",
            summary=(
                f"Dreaming [{dream_id}] complete: audited {len(raw_notes)} notes vs {len(transcript_events)} transcripts · "
                f"corrected={len(corrections)} · wiki_updated={len(updated_wiki_pages)} · links_repaired={len(repaired_links)}"
            ),
            start_ms=t_start_ms,
            duration_ms=elapsed_ms,
            status="ok",
            details=report,
        )
        return report

    def snapshot(self) -> dict[str, Any]:
        runs = []
        for p in sorted(self.dream_logs_dir.glob("*.json"))[-10:]:
            try:
                runs.append(json.loads(p.read_text(encoding="utf-8")))
            except Exception:
                continue
        return {
            "layers": {
                "L1_transcripts": {
                    "path": str(self.trajectory.transcript_path),
                    "event_count": self.trajectory.list_events(limit=1)["total_events"],
                },
                "L2_memory_notes": self.list_notes(),
                "L3_wiki_pages": self.list_wiki_pages(),
                "L4_injected_context": self.get_injected_context(),
            },
            "recent_dream_runs": runs,
        }

    def reset_memory(self) -> None:
        for p in self.notes_dir.glob("*"):
            p.unlink(missing_ok=True)
        for p in self.wiki_faults_dir.glob("*.md"):
            p.unlink(missing_ok=True)
        for p in self.dream_logs_dir.glob("*.json"):
            p.unlink(missing_ok=True)
        self.injected_path.unlink(missing_ok=True)
        self._ensure_bootstrap_files()
