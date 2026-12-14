---
name: AI Creative Lab
description: 跨境内容创作工作台的现有界面风格
colors:
  shell-bg: "#101114"
  sidebar-bg: "#0c0d10"
  dark-panel: "#15161b"
  dark-raised: "#1a1b21"
  dark-text: "#eeeff2"
  dark-muted: "#92949f"
  violet-accent: "#717ee4"
  agent-green: "#bce6c8"
  remix-canvas: "#fafbfc"
  remix-ink: "#262b32"
  remix-line: "#e6e9ed"
typography:
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, PingFang SC, sans-serif"
    fontSize: "16px"
    lineHeight: 1.6
  agent-response:
    fontFamily: "Sail Agent Serif, Georgia, PingFang SC, serif"
    fontSize: "16px"
    lineHeight: 1.8
rounded:
  control: "7px"
  node: "12px"
  canvas: "13px"
components:
  dark-button-primary:
    backgroundColor: "{colors.violet-accent}"
    textColor: "{colors.dark-text}"
    rounded: "{rounded.control}"
  remix-node:
    backgroundColor: "#fff"
    textColor: "{colors.remix-ink}"
    rounded: "{rounded.node}"
---

# Design System: AI Creative Lab

## Overview

**Creative North Star: 创作工作台。** 保留现有界面的信息密度和清晰分区，让用户能在素材、对话、镜头节点和制作结果之间快速定位。深色外壳承载导航与 Agent 对话；浅色画布承载可编辑的二创节点。此文档记录当前实现，不定义新的品牌方向。

## Colors

工作台全局底色为 `#101114`，侧栏为更深的 `#0c0d10`；浅色二创画布使用 `#fafbfc` 和白色节点。全局交互强调色为紫色 `#717ee4`，Agent 对话区单独使用柔和绿色 `#bce6c8`。二创画布中的节点边界与连接线偏冷灰蓝，避免用强调色覆盖所有信息。

## Typography

全局使用系统无衬线字族，并保留中文系统回退字体。正文基准为 16px、1.6 行高；工作台标签和节点说明更紧凑，通常约 10–14px。Agent 回答使用项目内的 Source Serif 字体文件注册为 `Sail Agent Serif`，配合中文回退字体。

## Layout

桌面端采用固定侧栏、顶部工具栏和主体工作区；创意画布将左侧对话与右侧流程画布并排。二创画布以可拖动节点组织参考素材、镜头和生成步骤；节点宽度依据内容类型变化。窄屏时相关区域堆叠，控件应保持可操作。

## Elevation & Depth

主要通过深浅分层和细边框区分区域。浅色节点使用轻微的软阴影（例如 `0 3px 14px #27374805`）；展开的画布和浮层使用更明显的阴影。

## Shapes

常规按钮约 7px 圆角，节点约 12px，画布边框约 13px。小型控件和素材缩略图保持较紧凑的圆角；边框线细且低对比。

## Components

按钮用背景、边框和文字颜色区分主次操作，并提供悬浮、禁用和键盘焦点状态。Agent 输入框是深绿色表面，发送按钮为浅绿色；二创画布节点为白色卡片，顶部有可拖动标题区域。节点内的媒体、字段和操作按制作顺序排列。

## Do's and Don'ts

- 沿用当前区域的主题：深色导航与 Agent 对话、浅色二创画布。
- 让素材、镜头证据和当前状态优先于装饰。
- 保留现有的紫色全局强调与绿色 Agent 强调的作用范围。
- **反 AI 味与克制设计**：
  - **数据决定控件**：纯文本节点点击只做干净的全文阅读浮窗，不出现空白图片占位框或无关的生图/生视频/替换按钮。
  - **拒绝大号饱和色胶囊按钮堆叠**：网页/代码/媒体预览卡片采用微缩窗口顶栏 + 全幅预览主体 + 克制文字链接/悬停提示，不在卡片内塞高饱和大药丸和多余白边。
  - **筛选与切换条单行紧凑**：同类筛选栏（如方案筛选、对比选择）统一采用单行横向滚动 + 文本截断省略 + 细腻边框，不塞入卡片内已有的冗余字段导致折行。
  - **先对齐同仓库成熟原语**：新增或修改 UI 前优先复用相邻视图已有样式语法，不另起炉灶写粗糙变体。
  - **多组画布聚焦淡化**：在多轮次/多路线画布中，选中或滚动聚焦某一组时，平滑淡化非当前组的节点与连线。

## 爆款研究台（/studio、/studio/radar）

研究页面采用深色操作界面，服务全平台热点发现与创作选题。该区域独立使用 `.studio-research-shell` 与 `.radar-desk` 作用域：背景 `#0d1015`，表面 `#141920`，边界 `#29313c`，主文字 `#edf1f6`，辅助文字 `#a1adbc`，操作强调 `#a2e6c8`。沿用本地 General Sans 与中文系统回退字体，数据使用等宽数字；表格、工具栏和证据详情保持紧凑密度。

五个工作流通过页内标签切换。搜索条件位于上方，分类榜单位于左侧，选中内容的指标、潜力构成和数据缺口位于右侧。窄屏中详情移到榜单下方。绿色代表可跟踪的信号与主操作，来源颜色仅用于识别。未接入、失败、示例与真实观测必须通过文字明确区分，不能只依赖颜色。

## 实验台执行画布（Liblib 参考）

用户指定的 Liblib 画布截图是此局部界面的视觉依据。执行画布以 `.experiment-workbench.lab-media-canvas` 为作用域，使用炭黑 `#191919` 底、22px 点距、`#414141` 网点、`#252525` 节点表面、`#e7e7e7` 主文字、`#a3a3a3` 辅助文字和 `#3b3b3b` 分隔。第二版媒体节点采用真实比例，横图、竖图、方图初始宽 320、220、266px，选中时允许等比例缩放到 160–720px，圆角 12px，标题和来源置于框外；素材完整显示。空产物按方法比例呈现真实等待状态。

白灰选中轮廓和 `#9acbf5` 平滑连线区分当前上下游关系，无关节点和连线弱化，绿色 `#bce6c8` 延续操作与完成语义。底部工具条只常驻核心动作，其余入口放入更多菜单；缩放与小地图按需使用。浮动创作面板可拖动和收起，集中编辑提示词、参考图、模型与生成参数；详情、历史和比较按需打开，保留画布宽度。媒体放大预览关闭后保留视口。此主题不改变路线提案、Agent 对话与普通二创画布的配色。详见 `docs/experiment-workbench.surface.md`，第二版功能核对和第三版计划见 `docs/experiment-canvas-v2-review.md`。
