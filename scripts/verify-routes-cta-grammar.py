#!/usr/bin/env python3
"""Outside-Judge static + WCAG 2.1 contrast audit for ExperimentRoutes Cobalt Pill CTA."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THEME_CSS = (ROOT / "src/experiment-theme.css").read_text(encoding="utf-8")
ROUTES_CSS = (ROOT / "src/experiment-routes.css").read_text(encoding="utf-8")
ROUTES_TSX = (ROOT / "src/ExperimentRoutes.tsx").read_text(encoding="utf-8")


def srgb_channel(hex_byte: int) -> float:
    c = hex_byte / 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return 0.2126 * srgb_channel(r) + 0.7152 * srgb_channel(g) + 0.0722 * srgb_channel(b)


def contrast_ratio(fg: str, bg: str) -> float:
    l1, l2 = luminance(fg), luminance(bg)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


failures: list[str] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    if condition:
        print(f"  [PASS] {name}" + (f" ({detail})" if detail else ""))
    else:
        msg = f"{name}: {detail}" if detail else name
        print(f"  [FAIL] {msg}")
        failures.append(msg)


print("=== Outside Judge: ExperimentRoutes Cobalt Pill & Ergonomics Audit ===")

# 1. Global workbench scope (no .lab-media-canvas gating on .lab-primary or .lab-btn-hint)
gated = re.findall(r"\.lab-media-canvas[^\n{]*:is\(\.lab-primary|\.lab-media-canvas[^\n{]*\.lab-btn-hint", THEME_CSS)
check("Cobalt Pill rules unscoped from .lab-media-canvas", len(gated) == 0, f"found {len(gated)} gated selectors")
check(
    "Global .lab-primary rule present in experiment-theme.css",
    ".experiment-workbench.intelligent-ui-surface[data-theme] :is(.lab-primary, .lab-composer-generate, .lab-canvas-add)" in THEME_CSS,
)

# 2. Zero descendant span leakage inside .lab-route-selection
leaky_span = re.search(r"\.lab-route-selection\s+span\s*\{", ROUTES_CSS)
check("No descendant `.lab-route-selection span` color/size leak", leaky_span is None)

# 3. WCAG 2.1 AA contrast verification (>= 4.5:1 for normal text on Cobalt Pill)
light_bg = re.search(r"--lab-cta-bg:\s*(#[0-9a-fA-F]{6})", THEME_CSS)
light_hover = re.search(r"--lab-cta-hover:\s*(#[0-9a-fA-F]{6})", THEME_CSS)
light_active = re.search(r"--lab-cta-active:\s*(#[0-9a-fA-F]{6})", THEME_CSS)
light_ink = re.search(r"--lab-cta-ink:\s*(#[0-9a-fA-F]{6})", THEME_CSS)
for label, bg_match in [("Light Cobalt default", light_bg), ("Light Cobalt hover", light_hover), ("Light Cobalt active", light_active)]:
    if bg_match and light_ink:
        ratio = contrast_ratio(light_ink.group(1), bg_match.group(1))
        check(f"WCAG AA contrast >= 4.5:1 ({label})", ratio >= 4.5, f"{light_ink.group(1)} on {bg_match.group(1)} = {ratio:.2f}:1")
    else:
        check(f"Token parsed ({label})", False, "missing CSS variable")

# 4. Ergonomics & discoverability guards
check("Top-of-brief primary Cobalt CTA present", "lab-routes-brief-actions" in ROUTES_TSX and "lab-routes-brief-actions" in ROUTES_CSS)
check("Centered floating action dock present", "lab-route-selection-dock" in ROUTES_TSX and "justify-content: center" in ROUTES_CSS)
check("Inline completed-route card CTA present", "lab-route-inline-cta" in ROUTES_TSX and "lab-route-inline-cta" in ROUTES_CSS)
check("⌘↵ keyboard shortcut wired for primary CTA", "⌘↵" in ROUTES_TSX and "event.metaKey || event.ctrlKey" in ROUTES_TSX)

# 5. Balanced CSS braces
for rel in ("src/experiment-theme.css", "src/experiment-routes.css"):
    txt = (ROOT / rel).read_text(encoding="utf-8")
    check(f"Balanced CSS braces in {rel}", txt.count("{") == txt.count("}"), f"{txt.count('{')} pairs")

if failures:
    print(f"\nAUDIT FAILED: {len(failures)} issue(s).")
    sys.exit(1)

print("\nALL OUTSIDE-JUDGE CHECKS PASSED.")
