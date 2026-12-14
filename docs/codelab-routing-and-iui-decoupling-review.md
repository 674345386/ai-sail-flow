# Code Lab 编码任务路由、`Intelligent UI` 解耦与实验台闭环复盘

- **日期**：2026-12-14
- **关联分支**：`feat/orca-coding-lab`
- **取证样本**：会话 `59189fcb-073c-44d4-a8e7-cc3b99575f07`（`data/agent-sessions/` + `data/langfuse-traces.json`）

## 1. 端到端闭环总览

![端到端闭环总览](./diagrams/01-end-to-end-loop.svg)

本次排查针对“个人科研主页落地页”建站任务未在首轮触发 **多路线提案 → 用户择优 → Code Lab 隔离预览与客观裁判 → 实验图谱同步** 这套 SOP 的问题，通过离线解析会话持久化状态与 7 轮 Langfuse Trace，按 **P0/P1 定级 → 5 个小里程碑逐步落地 → 每步回头复盘纠偏 → 永久回归断言沉淀** 完成闭环修复。

## 2. 黑匣子取证与核心根因

![核心根因与双轨解耦对比](./diagrams/02-root-cause-decoupling.svg)

1. **P0-1 入口路由正则漏判（首轮脱轨头号根因）**
   - 原 `server/prompts/router.ts` 中 `textAdvisoryPattern` 命中了首轮的“得出…指导prompt”，而豁免正则 `directMediaExecutionPattern` 漏掉了 `开发 / 网站 / 落地页`；且 `workspaceExecutionPattern` 同样漏掉高频中文/双语建站词（`弄 / 搭建 / 构建 / 开发` + `网站 / 落地页 / 主页 / 官网 / landing page`）。
   - 误判进入 `qa` 模式后，`creative-agent.ts` 执行 `mountMcp = !qaMode` 直接卸载全部 MCP 工具并把 `effort` 强降为 `low`，而原生 `fileChange` 未受只读限制，导致模型静默写盘生成 4 个工作台不可见的孤儿文件。
2. **P0-2 `Intelligent UI` (`presentation`) 全域泄漏并污染 Coding 任务**
   - 原先 `appendPresentationRequest()` 与 `presentationInstructions` 无条件注入到所有模式。关闭态（`text`）注入“不要生成 HTML 预览”导致 Turn 2 误导用户；开启态（`auto`）注入 OpenUI 手册并诱导在聊天中写 raw `html` 代码块，与 Code Lab 的 `publish_coding_preview` 争抢输出通道。
3. **P0-3 Code Lab 与「创作实验台」账本割裂**
   - `server/orca/orchestrator.ts` 中 `publishCodingPreview` 仅给单个节点写入 `qualityCheck`，未更新 `step` / 下游 `artifact` 的 `status`、`runId`、`content`，也未写入 `experiment.runs`，导致 4 条已完成路线在画布全部停留在 `planned`。
4. **P1 体验与效率缺陷**
   - Code Lab 4 路对比使用 `auto-fit, minmax(320px, 1fr)` 在宽屏排成 3+1 畸形网格，且多行 `approach` 挤爆卡片导致底部 `详情 / 采纳胜出` 按钮被截断。
   - `AgentWorkSummary.tsx` 在任务完成后未跳过末尾 `reply` 占位步，导致折叠栏仍显示进行时态 `已完成分析 · 正在编写交互预览与回答`。
   - `publish_coding_preview`（`harness` 上限 60 字符）与 `update_experiment(propose-routes)`（`families[].name` / `sources[].kind` / 顶层 `goal`）校验过严，造成多轮无谓重试。

## 3. 五个小里程碑实现与「回头看」纠偏

![五个小里程碑落地与回头复盘](./diagrams/03-milestones-and-reviews.svg)

| 里程碑 | 核心改动文件 | 落地内容 | 回头复盘捕获并修正的细节 |
| :--- | :--- | :--- | :--- |
| **M1 路由与解耦** | `server/prompts/router.ts`<br>`server/prompts/index.ts`<br>`server/creative-agent.ts`<br>`src/IntelligentUIAgentWorkspace.tsx` | 新增 `codingExecutionPattern` 与 `isCodingTask`；coding 任务跳过 `appendPresentationRequest` 与 OpenUI 手册注入；`qa` 模式收紧为 `read-only` 沙箱；明确前端 `Intelligent UI` 开关仅作用于非编码问答 A2UI | 对抗测试中发现初版可选后缀可能误伤“我要生成几张图片，帮我出几个prompt”，收紧动词后缀并完成 26 例正反回归校验 |
| **M2 双账本同步** | `server/orca/orchestrator.ts` | `publishCodingPreview` 同步流转 `step` 与下游 `artifact` 节点状态、写入 `experiment.runs` 并自动维护 `activeCompareRunIds`（最新 4 路） | 复盘补齐 `adoptCodingRun` 的反向同步：采纳胜出时同步更新 `plan.adopted` 与 `plan.selectedArtifactId` |
| **M3 Schema 容错** | `shared/orca.ts`<br>`shared/experiment-planning.ts`<br>`server/index.ts` | `harness` 放宽至 160、`approach` 放宽至 400；`publish_coding_preview` 纳入 `BUILTIN_ROUTE_TOOLS`；新增 `normalizeProposeRoutesInput()` 兼容常见模型字段别名 | 二次检查补全 `server/index.ts` 对 `normalizeProposeRoutesInput` 的导入 |
| **M4 前端与文案** | `src/OrcaCodeLabPanel.tsx`<br>`src/orca-code-lab.css`<br>`src/intelligent-ui/AgentWorkSummary.tsx` | 4 路对比固定为 2×2 均分矩阵、`approach` 两行截断、固定卡片高度与 `flex-shrink: 0` 头尾防按钮裁切、选择条自动换行；完成态跳过末尾 `reply` 占位步 | 核查窄屏 `<900px` 响应式降级单列，保证桌面与小屏均无裁切 |
| **M5 回归验收** | `scripts/agent-prompt-check.ts` | 写入 coding 路由断言、纯顾问型隔离断言以及 `auto`/`text` 下 `isCodingTask` 同版本且不加载 OpenUI 手册的解耦断言 | 对全部 12 个修改文件执行一致性与关键符号校验 |

## 4. 本地构建与验收命令

```bash
npm run check && npm run check:agent-prompt && npm run check:agent-presentation && npm run build
```
