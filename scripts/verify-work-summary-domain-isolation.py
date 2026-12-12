#!/usr/bin/env python3
"""
Outside Judge: Adversarial domain-isolation verifier for
- src/intelligent-ui/work-summary-classifier.ts
- src/bloub/bloubConfig.ts

Verifies that:
1. Source files contain ZERO banned polysemous media-leak regexes.
2. Exact regex rules extracted from production TS code pass 100% of
   adversarial cross-domain test cases (coding, animation, Q&A, image, video).
"""

import re
import sys
from pathlib import Path

ROOT = Path("/Users/cppeng/sop")
CLASSIFIER_TS = (ROOT / "src/intelligent-ui/work-summary-classifier.ts").read_text("utf-8")
BLOUB_TS = (ROOT / "src/bloub/bloubConfig.ts").read_text("utf-8")

# 1. Static regression guards against previously discovered domain-leak bugs
FORBIDDEN_SNIPPETS = [
    ("prompt|style|visual|aesthetic|camera", "Old broad visual/shot leak regex"),
    ("ffmpeg|concat|trim|merge|transcode|mux", "Old JS concat/trim/merge -> FFmpeg leak regex"),
    ("replace-audio|audio|bgm|music|soundtrack|voiceover", "Old generic audio/music -> 原片音轨 leak regex"),
    ("route|propose|workflow|method|plan", "Old generic route/method/plan -> 探索路线 leak regex"),
    ("推敲画面提示词与镜头细节", "Old hardcoded shot-detail copy on generic prompts"),
]

for snippet, reason in FORBIDDEN_SNIPPETS:
    assert snippet not in CLASSIFIER_TS, f"REGRESSION in classifier: {reason} ({snippet})"

assert "|渲染|" not in BLOUB_TS, "REGRESSION in bloubConfig: bare 渲染 leaks into 视频制作中"
assert "|画|" not in BLOUB_TS, "REGRESSION in bloubConfig: bare 画 leaks into 视觉生成中"
assert "|grid|visual" not in BLOUB_TS, "REGRESSION in bloubConfig: bare grid/visual leaks into 视觉生成中"

# 2. Extract exact regex patterns from work-summary-classifier.ts so the judge tracks live code
def extract_ts_regex(source: str, const_name: str) -> re.Pattern:
    m = re.search(rf"const {const_name}\s*=\s*/(.+?)/([gimsuy]*);", source)
    assert m, f"Could not find regex constant {const_name} in work-summary-classifier.ts"
    pattern, flags_str = m.group(1), m.group(2)
    flags = re.IGNORECASE if "i" in flags_str else 0
    return re.compile(pattern, flags)

EXPLICIT_VIDEO_SIGNAL = extract_ts_regex(CLASSIFIER_TS, "EXPLICIT_VIDEO_SIGNAL")
EXPLICIT_IMAGE_GEN_SIGNAL = extract_ts_regex(CLASSIFIER_TS, "EXPLICIT_IMAGE_GEN_SIGNAL")
EXPLICIT_CODING_SIGNAL = extract_ts_regex(CLASSIFIER_TS, "EXPLICIT_CODING_SIGNAL")
EXPLICIT_ANIMATION_SIGNAL = extract_ts_regex(CLASSIFIER_TS, "EXPLICIT_ANIMATION_SIGNAL")
EXPLICIT_UI_SIGNAL = extract_ts_regex(CLASSIFIER_TS, "EXPLICIT_UI_SIGNAL")
EXPLICIT_EXPERIMENT_ROUTE_SIGNAL = extract_ts_regex(CLASSIFIER_TS, "EXPLICIT_EXPERIMENT_ROUTE_SIGNAL")
EXPLICIT_VLM_QUALITY_SIGNAL = extract_ts_regex(CLASSIFIER_TS, "EXPLICIT_VLM_QUALITY_SIGNAL")

def simulate_summarize_think(detail: str, user_prompt: str = "") -> str:
    cleaned = detail.strip()
    prompt_ctx = user_prompt.strip()
    combined = f"{prompt_ctx}\n{cleaned}" if prompt_ctx else cleaned
    has_video = bool(EXPLICIT_VIDEO_SIGNAL.search(cleaned) or EXPLICIT_VIDEO_SIGNAL.search(prompt_ctx))
    has_img = bool(EXPLICIT_IMAGE_GEN_SIGNAL.search(cleaned) or EXPLICIT_IMAGE_GEN_SIGNAL.search(prompt_ctx))
    is_coding = bool(EXPLICIT_CODING_SIGNAL.search(combined)) and not has_video and not has_img

    if is_coding:
        if re.search(r"\b(?:test|debug|verify|check|inspect|review|lint|compile|judge|error|fix)\b|测试|调试|排查|核验|评测", cleaned, re.I):
            return "核验代码实现与运行细节"
        if EXPLICIT_ANIMATION_SIGNAL.search(cleaned) or (
            EXPLICIT_ANIMATION_SIGNAL.search(prompt_ctx)
            and re.search(r"\b(?:style|visual|effect|render|draw|loop|frame|speed|wind|layer|depth|color)\b", cleaned, re.I)
        ):
            return "设计交互动效与渲染逻辑"
        if EXPLICIT_UI_SIGNAL.search(cleaned):
            return "构思交互界面与样式布局"
        return "规划代码结构与实现逻辑"

    if re.search(r"\b(?:replace[-_\s]?audio|soundtrack|voiceover|bgm)\b|原片音轨|配音|配乐", cleaned, re.I):
        return "规划音轨与背景音乐处理方案"
    if re.search(r"\b(?:ffmpeg|ffprobe|transcode|remux)\b|音视频转码|音视频合成", cleaned, re.I):
        return "整理 FFmpeg 音视频处理参数"
    if EXPLICIT_IMAGE_GEN_SIGNAL.search(cleaned) and not has_video:
        return "整理图片生成提示词与参数"
    if re.search(r"\b(?:storyboard|keyframe|shot\s*list)\b|分镜|故事板|首尾帧", cleaned, re.I):
        return "梳理分镜结构与关键帧方案"
    if re.search(r"\b(?:minimax|kling|veo|generate_video|compose_video|animatic)\b|成片|视频生成|视频合成", cleaned, re.I):
        return "规划视频生成与成片合成步骤"
    if EXPLICIT_EXPERIMENT_ROUTE_SIGNAL.search(cleaned):
        return "评估并规划当前探索路线"
    if re.search(r"\b(?:cinematography|camera\s*(?:move|angle|pan|tilt|zoom)|shot\s*(?:composition|scale|prompt))\b|镜头语言|运镜|分镜提示词|景别", cleaned, re.I):
        return "推敲分镜构图与镜头细节"
    if has_img and re.search(r"\b(?:prompt|style|lighting|composition|aesthetic)\b", cleaned, re.I):
        return "推敲画面风格与生图提示词"
    if EXPLICIT_VLM_QUALITY_SIGNAL.search(cleaned):
        return "核验阶段产物与画面质量"
    if re.search(r"\b(?:quality|inspect|verify|check|review)\b|核验|检查|复核", cleaned, re.I):
        return "核验当前输出与细节"
    if EXPLICIT_UI_SIGNAL.search(cleaned):
        return "构思交互界面与组件布局"
    return "推导当前上下文与下一步执行策略"

VIDEO_LEAK_TERMS = ("镜头", "分镜", "成片", "原片", "视频", "FFmpeg", "画面提示词", "画面质量")

# 3. Adversarial non-video cases: MUST have ZERO video-leak terms
NON_VIDEO_ADVERSARIAL_CASES = [
    ("写一个雪花飘落动态展示", "The user prompt asks for a snowflake falling visual effect with smooth aesthetic style."),
    ("写一个雪花飘落动态展示", "Let's design the visual style and depth layers for the snowfall animation."),
    ("写一个雪花飘落动态展示", "Let's check and verify the canvas loop and wind physics."),
    ("写一个 React 路由示例", "We should plan the route method and use string.trim() and array.concat() to merge paths."),
    ("帮我写个 SQL 查留存", "Let's review the prompt and check the query quality."),
    ("解释一下 CSS Grid 布局", "Let's structure the visual layout and styling rules."),
    ("写一个网页音频播放器", "Using Web Audio API to play music and control volume."),
    ("帮我写一段 Python 爬虫", "Let's check the method and merge the JSON results."),
    ("帮我润色这段英文邮件", "Let's refine the style and tone of the prompt response."),
]

for user_prompt, thought in NON_VIDEO_ADVERSARIAL_CASES:
    out = simulate_summarize_think(thought, user_prompt)
    for bad in VIDEO_LEAK_TERMS:
        assert bad not in out, f"DOMAIN LEAK! prompt={user_prompt!r} thought={thought!r} -> {out!r} (leaked {bad!r})"

# 4. True-positive domain accuracy checks
TRUE_POSITIVE_CASES = [
    ("写一个雪花飘落动态展示", "Let's design the visual style for snowfall", "设计交互动效与渲染逻辑"),
    ("写一个雪花飘落动态展示", "Verify requestAnimationFrame cleanup and resize handler", "核验代码实现与运行细节"),
    ("帮我复刻这条参考视频", "Planning camera move and shot composition for scene 2", "推敲分镜构图与镜头细节"),
    ("帮我复刻这条参考视频", "Need to call compose_video and minimax to render clips", "规划视频生成与成片合成步骤"),
    ("帮我复刻这条参考视频", "Building storyboard keyframes for the 3x3 grid", "梳理分镜结构与关键帧方案"),
    ("帮我复刻这条参考视频", "Use ffmpeg to transcode and remux the clips", "整理 FFmpeg 音视频处理参数"),
    ("生成一张黑白动漫漂移图", "Refining visual style and prompt lighting for generate_image", "整理图片生成提示词与参数"),
    ("生成一张黑白动漫漂移图", "Refining style and aesthetic lighting", "推敲画面风格与生图提示词"),
    ("检查这段逻辑有没有 bug", "Let's review and verify the edge cases", "核验当前输出与细节"),
]

for user_prompt, thought, expected in TRUE_POSITIVE_CASES:
    got = simulate_summarize_think(thought, user_prompt)
    assert got == expected, f"MISMATCH: prompt={user_prompt!r} thought={thought!r}\n  expected={expected!r}\n  got     ={got!r}"

print(f"OUTSIDE JUDGE PASSED: {len(FORBIDDEN_SNIPPETS)} static guards + {len(NON_VIDEO_ADVERSARIAL_CASES)} adversarial zero-leak cases + {len(TRUE_POSITIVE_CASES)} true-positive cases.")
