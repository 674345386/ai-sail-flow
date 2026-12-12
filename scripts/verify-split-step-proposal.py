#!/usr/bin/env python3
"""Outside-Judge static audit for ExperimentSplitWorkbench route-proposal panel & route-binding bugfix."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DUAL_TSX = (ROOT / "src/ExperimentDualViews.tsx").read_text(encoding="utf-8")
WORKBENCH_TSX = (ROOT / "src/ExperimentWorkbench.tsx").read_text(encoding="utf-8")
DUAL_CSS = (ROOT / "src/experiment-dual-views.css").read_text(encoding="utf-8")

failures: list[str] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    if condition:
        print(f"  [PASS] {name}" + (f" ({detail})" if detail else ""))
    else:
        msg = f"{name}: {detail}" if detail else name
        print(f"  [FAIL] {msg}")
        failures.append(msg)


print("=== Outside Judge: Split Step Route-Proposal Refactor & Bugfix Audit ===")

# 1. Eliminate silent fallback to summaries[0] (the ROUTE B -> ROUTE A hijacking bug)
check("Zero `|| summaries[0]` silent fallback in ExperimentDualViews.tsx", "|| summaries[0]" not in DUAL_TSX)

# 2. Remove cluttered technical controls from split step panel
for forbidden in ("编辑参数", "备选方法", "本步输入（参考素材 / 上游）", "该步骤产物", "SlidersHorizontal"):
    check(f"Removed `{forbidden}` from ExperimentDualViews.tsx", forbidden not in DUAL_TSX)

# 3. Direct Route Proposal resolution & rendering
for required in (
    "selection?.proposalId || linkedPlan?.proposalId",
    "selection?.routeId || linkedPlan?.routeId",
    "route.expectedOutcome",
    "route.description",
    "route.tradeoff",
    "routeReadinessLabels[route.readiness]",
    "lab-split-route-card",
    "lab-split-route-cta",
    "onExecuteRoute(proposal.id, route.id)",
):
    check(f"Present `{required}` in ExperimentDualViews.tsx", required in DUAL_TSX)

# 4. End-to-end wiring in ExperimentWorkbench.tsx
for required in ("executeProposalRoute", "onExecuteRoute={(pId, rId) => void executeProposalRoute(pId, rId)}", "experimentRoutePrompt"):
    check(f"Wired `{required}` in ExperimentWorkbench.tsx", required in WORKBENCH_TSX)

# 5. Balanced CSS braces
check("Balanced CSS braces in src/experiment-dual-views.css", DUAL_CSS.count("{") == DUAL_CSS.count("}"), f"{DUAL_CSS.count('{')} pairs")

if failures:
    print(f"\nAUDIT FAILED: {len(failures)} issue(s).")
    sys.exit(1)

print("\nALL OUTSIDE-JUDGE CHECKS PASSED.")
