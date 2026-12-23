import type { Dict } from './i18n';

/* All landing-page + login copy. The Chinese entry is the source of truth for meaning; English mirrors it. */
const zh = {
  nav: { home: '回到首页', aria: '首页导航', overview: '概览', models: '拆解', tools: '工具', creator: 'AI Creative Lab 创作营', account: '账号', signIn: '登录' },
  announcement: { aria: '产品公告', message: '限时优惠：订阅享 8 折，活动截至 11 月 30 日', details: '了解功能', action: '立即体验', close: '关闭促销公告' },
  omniAnnouncement: { aria: 'Omni 1.2 新模型发布公告', title: 'Omni 1.2 全新登场！', message: '最新视频模型现已加入 AI Creative Lab，画质更清晰、参考控制更精准、视频更长。', action: '立即体验', close: '关闭 Omni 1.2 公告' },
  hero: {
    kicker: '为电商出海而创作',
    lead: '您的专属 AI 出海创意视频工作室，', lead2: '从真实视频与市场洞察出发，让好创意走向全球。',
    auto: '自动制作视频', manual: '进入 AI Creative Lab 制作',
    note: '邮箱验证后即可访问 · 登录用户共用工作区',
    pause: '暂停背景动画', play: '播放背景动画',
  },
  showcase: {
    title: ['四条创作链路，', '同一套科学实验工作台。'],
    description: '视频、图像、AI Coding 与品味 Studio 不再割裂在不同工具里。输入一次意图，并行跑通多条模型与方法路线，在同一画布对照、评测并交付胜出版本。',
    tabs: '选择创作形态', workflow: '创作流程', openFlow: '打开创作 Agent', fromScratch: '从空白开始',
    note: '登录后即可开始创作', preparing: '正在准备工作区', videoPreview: '动态预览', imagePreview: '场景示意',
    cases: {
      commerce: {
        label: '视频', title: ['拆透一条参考，', '并行跑出多版动态成片。'],
        description: '自动提取参考片的分镜节奏、景别与运镜语法，挂载你的主体素材，跨视频模型并发生成多路首帧与动态片段，在执行画布逐镜对照、局部重拍与合成。',
        workflow: '多路视频实验', steps: ['分镜逆向', '多模型并发', '对照精修'], action: '发起视频实验', prompt: '',
      },
      ads: {
        label: '图片', title: ['锁定同一份设定，', '让构图与光影同台对照。'],
        description: '从商业产品棚拍、质感静物到概念主视觉，固定主体与场景基线，并行调用多组生图模型与美学路线出图，直接对比材质、构图张力与文字还原度。',
        workflow: '多路线图像工坊', steps: ['基线锁定', '并行出图', '定稿沉淀'], action: '发起图像实验',
        prompt: '我想创作一组高质量商业视觉图片。请先和我确认主体、场景、光影风格与构图比例，再帮我设计多组生图方案并并行生成对比。',
      },
      ugc: {
        label: 'AI Coding', title: ['多路并行编码，', '用客观裁判筛出可上线版本。'],
        description: '在 Code Lab 中同时调度不同模型 Provider 与 Agent Harness，于隔离沙箱实时构建可交互原型，自动执行语法、运行时与多视口校验，并排全屏对比后一键采纳。',
        workflow: 'Code Lab 评测场', steps: ['规格拆解', '沙箱并发', '裁判验收'], action: '进入 Code Lab',
        prompt: '我想用 AI Coding 构建一个交互式应用或工具。请先和我确认核心功能、交互形态与验收标准，再帮我规划不同技术路线并行实现与评测。',
      },
      talking: {
        label: '品味 Studio', title: ['把审美判断写成资产，', '让每次输出都克制且高级。'],
        description: '拒绝千篇一律的 AI 模板感。将排版韵律、色彩克制、镜头质感与交互细节沉淀为可挂载的 Skill 与品味基准，跨视频、图像与代码持续复用。',
        workflow: '品味资产体系', steps: ['品味锚定', '规则提炼', '跨模态挂载'], action: '进入品味 Studio',
        prompt: '我想在品味 Studio 中梳理一套高辨识度的视觉与交互品味标准。请先和我确认参考方向、色彩情绪与排版气质，再帮我提炼可复用的风格指南与示例。',
      },
    },
  },
  heroAlt: {
    a: { eyebrow: '跨境电商 AI 视频工作室', pre: '为', post: '市场打造创意视频', markets: ['美国', '英国', '德国', '法国', '日本', '巴西', '澳大利亚'] },
    b: { title: ['好创意，', '走向每一个市场。'], pre: '', post: '，都在一个工作台完成。', uses: ['拆解参考视频', '换新人物二创', '本地化配音与字幕', '导出制作包'] },
    c: { badge: 'AI 创作工作台', steps: ['参考视频', '镜头拆解', '二创', '成片'], stepsAria: '制作流程' },
  },
  tools: {
    aria: '工具', title: ['从发现热点到完成创作，', '让好想法成为好作品'] as [string, string],
    aside: '实时跟进业界最强的生成模型，用最先进的制作流程，把每一个热点变成你的作品。',
    modelsAria: '支持的模型（按字母排序）',
    columns: [
      { label: 'AIGC图片和视频', alt: '两位好友并肩走过街头，快门闪过，红西装与白裙换成蓝夹克与驼色风衣', title: '从灵感生成画面，让图像与视频一站成型。', body: '在同一个工作台完成参考拆解、图片生成与视频创作。融合前沿多模态模型与分镜工作流，把创意快速转化为高质量的视觉成片，让每个想法都能直接落地。', actions: ['开始创作', '了解更多'], note: 'AI 换装短片 · 五秒，两套造型' },
      { label: 'AI Coding', alt: 'Stipple Lab 点阵实验工作台，展示实时画布和可调图像参数', title: '从一个想法出发，用 AI 高效构建与迭代产品。', body: '将自然语言转化为可运行的原型、交互界面与自动化工具。借助 Agent 协作完成代码编写、调试与优化，缩短从构想到上线交付的每一步。', actions: ['立即体验', '查看指南'], note: '' },
      { label: 'Discovery Lab实验', alt: '红色与蓝色光线穿过透明棱镜的创意实验图像', title: '探索前沿 AI 能力，在实验中发现新的可能。', body: '持续验证最新模型、多模态交互与 Agent 编排方案。将开放式探索转化为可复用的原型与实战经验，为下一代创意与工程工具提前探路。', actions: ['进入 Taste Engine', '探索实验项目'], note: '' },
    ],
  },
  statement: {
    eyebrow: '多模态 AIGC 实验与评测矩阵', title: ['把创意与工程决策，', '从抽卡拉回对照实验。'] as [string, string],
    body: '面对视频、图像与 AI Coding 等开放式任务，单模型单轮推理存在不可控的方差。AI Creative Lab 在共享基线之上编排多 Provider、多 Agent Harness 与显式策略分支，通过零首字延迟损耗的旁路可观测与双轨裁判，将每次生成转化为可复现、可审计的工程实验。',
    stats: [['3-Level', '科学探索深度路由'], ['DAG 拓扑', '并行分叉与原子剪枝'], ['Zero-TTFT', '旁路轨迹与双轨裁判']] as [string, string][],
    upload: '进入实验工作台',
    reels: [
      { market: '01 · Inference Routing', category: '异构模型与模态路由', note: '统一 Responses API 调度推理、图像与视频后端，动态控制 Reasoning Effort、Prompt Cache 命中与幂等重试' },
      { market: '02 · Agent Harness', category: '沙箱运行时与 MCP 总线', note: '独立 Codex App Server 进程与 Workspace-Write 沙箱隔离，挂载 platform_tools MCP 与 Side Chat 旁路分叉' },
      { market: '03 · Exploration DAG', category: '科学探索与并行拓扑', note: '三档科学探索路由将同一意图展开为显式路线矩阵，在无限执行画布上并行分叉、局部重跑与原子剪枝' },
      { market: '04 · Sideband Telemetry', category: 'B2/B1 双视角轨迹与账本', note: '非阻塞旁路采集零首字延迟损耗，同一条轨迹同时呈现 B1 业务语义、B2 并发引擎 DAG 与 Langfuse 成本账本' },
      { market: '05 · Dual-Track Judge', category: '确定性校验与资产沉淀', note: 'Code Lab 自动串联语法、构建、多视口运行时验证与 LLM Rubric 审阅，胜出方案一键沉淀为可复用品味 Skill' },
    ],
    reelAlt: (market: string, category: string) => `${market} · ${category} 系统架构视图`,
    footnote: '每条分支均在隔离工作区与统一基线下并行运行，上下文水位、Prompt Cache 命中率、工具轨迹与成本账本全程可复现。',
    swipe: '左右滑动查看 5 个核心架构层 →',
    platforms: '架构覆盖 多模态生成 · Code Lab · 执行画布 DAG · 品味 Skill 资产化',
  },
  steps: {
    eyebrow: '实验编排与收敛闭环', title: '一次意图，走完可复现的五步实验闭环',
    body: '从共享基线与科学探索深度出发，经多维变量矩阵展开、隔离沙箱并行执行、双轨客观裁判，最终收敛为可交付产物或团队级 Skill 资产。',
    items: [
      { title: '锁定共享基线与科学探索深度', body: '固定同一份意图、参考素材与上下文预算水位，在标准 / 深度 / 关闭三档科学探索模式中确定推理投入与分叉宽度，从源头消除对照偏差。', meta: '共享基线 · 3-Level 探索 · 预算水位锁' },
      { title: '编排 Provider × Harness × 策略矩阵', body: '显式声明推理模型、多模态生成后端、Agent Harness 与执行策略（单轮基线、多角色流水线或首尾帧约束链路），让所有变量清晰可比。', meta: 'Responses API · MCP 总线 · 显式变量矩阵' },
      { title: '隔离沙箱并行分叉与旁路遥测', body: '各候选分支在独立沙箱与工作区同步启动，支持 Side Chat 零污染分叉；旁路事件流以零 TTFT 损耗实时回传 B2/B1 双层执行轨迹。', meta: 'Workspace 隔离 · 幂等调度 · Zero-TTFT 轨迹' },
      { title: '全屏同屏对照与双轨客观裁判', body: '在执行画布与 Code Lab 中全屏并排检视图像、视频与可交互页面，同步叠加确定性构建、多视口运行时校验、LLM Rubric 评分与缓存成本账本。', meta: '全屏并排对照 · Deterministic Judge · Langfuse 账本' },
      { title: '采纳胜出分支，或原子分叉沉淀 Skill', body: '直接交付胜出产物与完整评测账本；或对任意 DAG 节点执行原子剪枝与二轮分叉，将验证有效的审美与工程范式固化为可挂载 Skill。', meta: '原子 DAG 分叉 · 产物交付 · Skill 配方沉淀' },
    ],
  },
  compare: {
    eyebrow: '系统架构与核心流转原理', title: ['拆开黑盒，看清每一条实验分支', '如何在底层并行运转。'] as [string, string],
    body: '从路线提案的控制平面、DAG 轮次并行拓扑，到执行画布与确定性自动质检——切换下方三张架构原理图，直观查看 AI Creative Lab 的真实工程底座与数据流转。',
    tabsAria: '切换系统架构与原理视图',
    specs: [
      { title: '控制平面与基线锁', items: ['统一意图、参考素材与 Token 预算水位', '三档科学探索路由动态分配 Reasoning Effort', 'Provider × Harness × 策略显式变量解耦'] },
      { title: '并发执行与旁路观测', items: ['独立沙箱与 platform_tools MCP 隔离运行', 'Idempotency-Key 幂等媒体调度与 Side Chat 分叉', 'Zero-TTFT 旁路事件流驱动 B2/B1 双层轨迹'] },
      { title: '确定性裁判与闭环沉淀', items: ['语法、构建与多视口 Headless 运行时校验', 'LLM Rubric 评分叠加 Prompt Cache 成本账本', '胜出产物一键交付或蒸馏为团队级 Skill 资产'] },
    ],
  },
  creator: {
    eyebrow: 'AI CREATIVE LAB · 协作工作流', title: ['不同创作角色，', '共用一套可复现的实验工作流。'] as [string, string],
    body: '无论你在做商业短片、视觉概念、交互原型还是品味体系沉淀，AI Creative Lab 都把「灵感 → 多路并发 → 客观对照 → 资产复用」收束在同一套工作台里。',
    tabsAria: '选择创作角色', enter: '进入工作台',
    sceneAlt: (name: string) => `${name}的工作场景示意`,
    teams: [
      { name: '视觉与视频导演', line: '一条参考，如何可控地演化出多路成片？', body: '在执行画布中拆解参考片的镜头语法与节奏，挂载产品或角色资产，并行调度多家视频与图像模型生成候选镜头，逐帧对比后定稿合成。' },
      { name: 'AI 产品与前端工程师', line: '怎样跳过反复抽卡，一次筛出可交付原型？', body: '在 Code Lab 中为同一份需求编排多组模型 Provider 与执行路线，在隔离沙箱并行生成可运行页面，通过自动构建与运行时裁判直接选出最优实现。' },
      { name: '设计系统与品味主理人', line: '如何把高阶审美沉淀成团队可复用的 Skill？', body: '把排版比例、材质克制、光影语言与交互细节提炼为结构化品味 Skill，在对话中随时 @ 挂载，让视频、图像与前端代码保持统一的设计气质。' },
      { name: '增长与创意实验团队', line: '面对多方向创意，如何用证据而不是直觉做决定？', body: '锁定同一份 brief 与预算上限，并发探索多种视觉钩子与叙事路线，借助同屏对比、Token 成本账本与全链路 Trajectory 复盘每次胜出原因。' },
    ],
    marketsTitle: '四大核心创作链路 · 同一套并行实验底座',
    labels: { lang: '核心输入', platform: '实验机制', tone: '交付产物' },
    markets: [
      { name: '视频工坊', tag: '01 · VIDEO', lang: '参考视频 · 分镜脚本 · 主体素材', platform: '分镜逆向 · 首尾帧多路并发', tone: '可控运镜成片与分镜资产包' },
      { name: '图像工坊', tag: '02 · IMAGE', lang: '视觉设定 · 构图参考 · 风格锚点', platform: '多模型并行出图 · 细节局部精修', tone: '商业主图、概念视觉与高分定稿' },
      { name: 'Code Lab', tag: '03 · CODING', lang: '自然语言规格 · 交互稿 · 验收标准', platform: 'Provider × Harness 沙箱竞速', tone: '客观裁判通过的可运行原型与代码' },
      { name: '品味 Studio', tag: '04 · TASTE', lang: '灵感样本 · 视觉规范 · 审美偏好', platform: '风格提炼 · Skill 资产化挂载', tone: '团队级可复用品味基准与设计规则' },
    ],
  },
  cta: { title: ['挑一条你最想复刻的视频，', '现在就开始拆。'] as [string, string], primary: '拆解我的第一条视频' },
  footer: { top: '回到顶部', enter: '进入工作台' },
  toc: { title: '本页目录', examples: '创作示例', overview: '应用场景', tools: '创作工具', made: '多模型评测', models: '实验流程', compare: '方案对比', creator: '创作工作流', start: '开始创作' },
  boot: { restoring: '正在恢复工作台…' },
};
export type LandingMessages = typeof zh;

const en: LandingMessages = {
  nav: { home: 'Back to home', aria: 'Main navigation', overview: 'Overview', models: 'Breakdown', tools: 'Tools', creator: 'AI Creative Lab Studio', account: 'Account', signIn: 'Sign in' },
  announcement: { aria: 'Announcement', message: 'Limited-time offer: 20% off subscriptions, through November 30', details: 'See features', action: 'Try it now', close: 'Dismiss promotion' },
  omniAnnouncement: { aria: 'Omni 1.2 model launch announcement', title: 'Introducing Omni 1.2!', message: 'Our latest video model, now in AI Creative Lab. Better quality. More control. Longer clips.', action: 'Try it now', close: 'Dismiss Omni 1.2 announcement' },
  hero: {
    kicker: 'Made for cross-border e-commerce',
    lead: 'Your own AI studio for global creative video — ', lead2: 'built on real videos and market insight, so great ideas travel worldwide.',
    auto: 'Auto-create a video', manual: 'Create in AI Creative Lab',
    note: 'Verify your email to get access · Signed-in users share one workspace',
    pause: 'Pause background video', play: 'Play background video',
  },
  showcase: {
    title: ['Four creative tracks.', 'One scientific studio.'],
    description: 'Video, imagery, AI coding, and Taste Studio no longer live in separate silos. Enter one brief, run parallel model and method routes side by side, and ship the verified winner from one canvas.',
    tabs: 'Choose a creative medium', workflow: 'Creative workflow', openFlow: 'Open Creative Agent', fromScratch: 'Start from scratch',
    note: 'Sign in to start creating', preparing: 'Preparing your workspace', videoPreview: 'Live preview', imagePreview: 'Illustrative preview',
    cases: {
      commerce: {
        label: 'Video', title: ['Deconstruct one reference.', 'Fan out controlled motion cuts.'],
        description: 'Extract pacing, framing, and camera grammar automatically, mount your subject assets, and race frontier video models in parallel with shot-by-shot canvas control.',
        workflow: 'Parallel Video Lab', steps: ['Shot breakdown', 'Multi-model fan-out', 'Side-by-side cut'], action: 'Start video lab', prompt: '',
      },
      ads: {
        label: 'Image', title: ['Lock one visual brief.', 'Compare light and craft live.'],
        description: 'From product hero shots to editorial concepts, keep subject and scene baselines fixed while racing image models and art directions side by side until the strongest frame lands.',
        workflow: 'Multi-Route Image Studio', steps: ['Lock baseline', 'Parallel gen', 'Curate & ship'], action: 'Start image lab',
        prompt: 'I want to create studio-grade visuals. First help me define the subject, setting, lighting direction, and aspect ratio, then propose parallel visual routes to compare.',
      },
      ugc: {
        label: 'AI Coding', title: ['Build in parallel sandboxes.', 'Ship the objectively verified winner.'],
        description: 'Orchestrate multiple model providers and agent harnesses in Code Lab, verify syntax, runtime, and responsive layouts automatically, and inspect live previews full-screen side by side.',
        workflow: 'Code Lab Arena', steps: ['Spec matrix', 'Sandbox fan-out', 'Objective judge'], action: 'Open Code Lab',
        prompt: 'I want to build an interactive app or tool with AI Coding. First help me define the core functionality, UX, and acceptance criteria, then plan parallel implementation routes to benchmark.',
      },
      talking: {
        label: 'Taste Studio', title: ['Turn aesthetic judgment', 'into reusable creative assets.'],
        description: 'Move past generic AI templates. Distill typography, color restraint, lighting, and interaction craft into mountable Skills and taste benchmarks shared across video, image, and code.',
        workflow: 'Taste Asset System', steps: ['Taste anchor', 'Distill rules', 'Mount anywhere'], action: 'Open Taste Studio',
        prompt: 'I want to define a distinctive visual and interaction taste system in Taste Studio. First help me align on references, color mood, and typographic voice, then distill reusable style guidelines.',
      },
    },
  },
  heroAlt: {
    a: { eyebrow: 'AI video studio for cross-border e-commerce', pre: 'Creative video for', post: '', markets: ['the US', 'the UK', 'Germany', 'France', 'Japan', 'Brazil', 'Australia'] },
    b: { title: ['Great ideas,', 'ready for every market.'], pre: '', post: ' — all in one workspace.', uses: ['Break down reference videos', 'Remix with new characters', 'Localise voiceover & captions', 'Export a production pack'] },
    c: { badge: 'Cross-border content studio', steps: ['Reference video', 'Shot breakdown', 'Remix', 'Final video'], stepsAria: 'Production flow' },
  },
  tools: {
    aria: 'Tools', title: ['From trend to final cut —', 'good ideas become great work'],
    aside: 'We keep up with the strongest generative models as they ship, and pair them with a modern production workflow to turn every trend into your own work.',
    modelsAria: 'Supported models (alphabetical)',
    columns: [
      { label: 'AIGC Image & Video', alt: 'Two friends walk down the street. A flash swaps their red blazer and white dress for a blue jacket and a camel coat.', title: 'Turn ideas into studio-grade images and video in one flow.', body: 'Break down references, generate visuals, and produce video in a single workspace. Pair frontier generative models with a structured shot workflow to move cleanly from concept to final cut.', actions: ['Start creating', 'Learn more'], note: 'AI fashion film · Two looks in five seconds' },
      { label: 'AI Coding', alt: 'Stipple Lab dot-art workspace with a live canvas and adjustable image parameters', title: 'Go from an idea to working software with ease.', body: 'Turn natural language into interactive prototypes, web apps, and automated workflows. Collaborate with coding agents to write, debug, and ship faster at every stage of development.', actions: ['Try it now', 'Read the guide'], note: '' },
      { label: 'Discovery Lab', alt: 'Creative experiment image of red and blue light passing through a transparent prism', title: 'Explore frontier AI capabilities through hands-on experiments.', body: 'Test emerging models, multimodal workflows, and new agent patterns in the open. Turn early prototypes into reusable building blocks that shape what comes next.', actions: ['Open Taste Engine', 'See experiments'], note: '' },
    ],
  },
  statement: {
    eyebrow: 'MULTI-MODAL EXPERIMENT & EVAL MATRIX', title: ['Turn creative generation', 'into controlled experiments.'],
    body: 'Open-ended video, image, and AI coding tasks suffer from high single-run variance. AI Creative Lab orchestrates multi-provider models, isolated agent harnesses, and explicit strategy branches on a locked baseline—paired with zero-TTFT sideband telemetry and dual-track judges for reproducible engineering decisions.',
    stats: [['3-Level', 'scientific exploration router'], ['DAG Topology', 'parallel fork & atomic prune'], ['Zero-TTFT', 'sideband trace & dual judge']],
    upload: 'Open experiment workspace',
    reels: [
      { market: '01 · Inference Routing', category: 'Multi-provider dispatch', note: 'Unified Responses API across reasoning, image, and video backends with Reasoning Effort, Prompt Cache tracking, and idempotent recovery' },
      { market: '02 · Agent Harness', category: 'Sandbox & MCP bus', note: 'Dedicated Codex App Server runtimes with workspace-write isolation, platform_tools MCP mounting, and Side Chat branching' },
      { market: '03 · Exploration DAG', category: 'Parallel topology', note: '3-level scientific exploration fans one intent into explicit strategy routes on an infinite execution canvas with atomic DAG pruning' },
      { market: '04 · Sideband Telemetry', category: 'B2/B1 trace & ledger', note: 'Non-blocking sideband capture adds zero TTFT overhead while uniting B1 business narratives, B2 engine DAGs, and Langfuse cost ledgers' },
      { market: '05 · Dual-Track Judge', category: 'Deterministic QC & Skills', note: 'Code Lab chains syntax, build, and multi-viewport runtime verification with LLM rubric review—distilling winners into reusable Skills' },
    ],
    reelAlt: (market, category) => `${market} · ${category} architecture view`,
    footnote: 'Every branch runs in an isolated workspace on a locked baseline with reproducible context watermarks, cache hit rates, and cost ledgers.',
    swipe: 'Swipe to inspect all 5 architecture layers →',
    platforms: 'Built for Multimodal Generation · Code Lab · Execution Canvas DAG · Taste Skill Assets',
  },
  steps: {
    eyebrow: 'EXPERIMENT & CONVERGENCE LOOP', title: 'One intent, five reproducible experiment stages',
    body: 'Move from a locked baseline and exploration depth through explicit variable matrices, isolated parallel execution, and dual-track judges—shipping verified artifacts or distilling reusable team Skills.',
    items: [
      { title: 'Lock shared baseline & exploration depth', body: 'Pin the exact brief, reference media, and context budget watermark. Choose standard, deep, or off scientific exploration to govern reasoning effort and branch width fairly.', meta: 'Shared baseline · 3-Level exploration · Budget lock' },
      { title: 'Compose Provider × Harness × Strategy matrix', body: 'Declare reasoning models, multimodal backends, agent harnesses, and execution strategies (direct baseline, multi-role pipeline, or keyframe-constrained flow) as explicit variables.', meta: 'Responses API · MCP bus · Explicit matrix' },
      { title: 'Fan out in isolated sandboxes with sideband trace', body: 'Launch candidate branches concurrently in clean workspaces with Side Chat isolation while zero-TTFT sideband streams capture both B1 semantics and B2 engine DAGs.', meta: 'Workspace isolation · Idempotent dispatch · Zero-TTFT trace' },
      { title: 'Compare full-screen with dual-track judges', body: 'Inspect frames, video cuts, and live Code Lab apps side by side alongside deterministic build/multi-viewport runtime checks, LLM rubric scores, and prompt-cache cost ledgers.', meta: 'Full-screen arena · Deterministic Judge · Langfuse ledger' },
      { title: 'Promote the winner or fork into reusable Skills', body: 'Ship the verified artifact with its audit ledger, prune or fork any DAG node for a focused second round, or distill proven taste and engineering rules into mountable Skills.', meta: 'Atomic DAG fork · Verified delivery · Skill distillation' },
    ],
  },
  compare: {
    eyebrow: 'SYSTEM ARCHITECTURE & DATAFLOW', title: ['Look inside the engine:', 'how parallel branches actually run.'],
    body: 'From control-plane route proposals and multi-round DAG topology to the execution canvas and deterministic QC loop—switch between the three architecture diagrams below to inspect the real engineering stack.',
    tabsAria: 'Switch system architecture diagram',
    specs: [
      { title: 'Control plane & baseline lock', items: ['Shared intent, reference assets & token watermark', '3-level scientific exploration routing & Reasoning Effort', 'Explicit Provider × Harness × Strategy decoupling'] },
      { title: 'Parallel runtime & sideband trace', items: ['Isolated sandboxes with platform_tools MCP bus', 'Idempotency-Key media dispatch & Side Chat forks', 'Zero-TTFT sideband stream powering B2/B1 traces'] },
      { title: 'Deterministic judge & distillation', items: ['Syntax, build & multi-viewport headless runtime checks', 'LLM rubric scoring paired with Prompt Cache ledger', 'One-click winner delivery or Taste Skill distillation'] },
    ],
  },
  creator: {
    eyebrow: 'AI CREATIVE LAB · WORKFLOWS', title: ['Every creative role,', 'one reproducible experiment loop.'],
    body: 'Whether you direct motion campaigns, craft visual concepts, ship interactive software, or codify design taste, AI Creative Lab unifies intent, parallel execution, objective comparison, and reusable assets.',
    tabsAria: 'Choose your creative role', enter: 'Open the workspace',
    sceneAlt: name => `Illustrative work scene: ${name}`,
    teams: [
      { name: 'Visual & Video Directors', line: 'Evolve one reference into controlled multi-route cuts.', body: 'Deconstruct reference pacing and camera grammar on the execution canvas, mount product or character assets, and race frontier video and image models side by side before final cut.' },
      { name: 'AI Product & Frontend Engineers', line: 'Skip blind prompt rerolls and ship verified prototypes.', body: 'Compose Provider × Harness matrices in Code Lab, run parallel isolated sandboxes for the same spec, and promote the winner backed by automated build and runtime judges.' },
      { name: 'Design Systems & Taste Curators', line: 'Codify aesthetic restraint into mountable team Skills.', body: 'Distill typography, color discipline, lighting, and UI polish into reusable Taste Skills you can @-mention across video, imagery, and frontend generation.' },
      { name: 'Growth & Creative Experiment Teams', line: 'Pick winning creative directions with evidence, not guesswork.', body: 'Lock a shared brief and budget cap, explore visual hooks and narrative routes in parallel, and review side-by-side diffs alongside token ledgers and full execution trajectories.' },
    ],
    marketsTitle: 'Four core creative tracks · One parallel experiment foundation',
    labels: { lang: 'Core inputs', platform: 'Experiment loop', tone: 'Verified outputs' },
    markets: [
      { name: 'Video Studio', tag: '01 · VIDEO', lang: 'Reference clips · Storyboards · Subject assets', platform: 'Shot breakdown · Parallel keyframe & motion', tone: 'Controlled motion cuts & reusable shot packs' },
      { name: 'Image Studio', tag: '02 · IMAGE', lang: 'Art direction · Framing refs · Style anchors', platform: 'Multi-model fan-out · Precision refinement', tone: 'Hero product shots, concepts & final frames' },
      { name: 'Code Lab', tag: '03 · CODING', lang: 'Natural-language specs · UI briefs · Criteria', platform: 'Provider × Harness isolated sandbox race', tone: 'Judge-verified interactive prototypes & code' },
      { name: 'Taste Studio', tag: '04 · TASTE', lang: 'Visual anchors · Design tokens · Taste cues', platform: 'Style distillation · Mountable Skill assets', tone: 'Team-wide taste standards & reusable Skills' },
    ],
  },
  cta: { title: ['Pick the video you most want to recreate —', 'and start breaking it down now.'], primary: 'Break down my first video' },
  footer: { top: 'Back to top', enter: 'Open the workspace' },
  toc: { title: 'On this page', examples: 'Examples', overview: 'Use cases', tools: 'Creative tools', made: 'Model evaluation', models: 'Experiment steps', compare: 'Compare results', creator: 'Workflows', start: 'Get started' },
  boot: { restoring: 'Restoring your workspace…' },
};
export const LANDING: Dict<LandingMessages> = { en, 'zh-CN': zh };

const authZh = {
  close: '关闭账号窗口', account: '我的账号', avatar: '我的头像', method: (m: string) => `${m}登录`,
  methods: { Google: 'Google', email: '邮箱', account: '账号' },
  kept: '登录状态会在此浏览器中保留，你可以使用自己的私有云端素材。', editProfile: '编辑个人资料', signOut: '退出登录',
  menu: { editProfile: '编辑资料', shuffleAvatar: '随机换头像', shufflingAvatar: '正在更换头像…' },
  codeTitle: '输入邮箱验证码', title: '登录 AI Creative Lab', sentTo: '验证码已发送至 ', intro: '登录账号，进入你的创意工作区。',
  google: '使用 Google 登录', emailDivider: '或使用邮箱验证码', googleOff: 'Google 登录暂未开通，请使用邮箱验证码。',
  notConnected: '登录服务尚未连接，请联系管理员。', emailLabel: '邮箱地址', emailPlaceholder: '输入邮箱地址', emailOff: '邮箱登录暂未开通，请稍后再试。',
  codeLabel: '邮箱中的数字验证码', codePlaceholder: '输入验证码', changeEmail: '更换邮箱', resendIn: (s: number) => `${s} 秒后重新发送`, resend: '重新发送验证码',
  spam: '没有收到邮件时，可以检查垃圾邮件文件夹。', openMail: (name: string) => `打开 ${name}`, newTab: '（在新标签页打开）', verify: '验证并登录', sendIn: (s: number) => `${s} 秒后可再次发送`, send: '发送邮箱验证码',
  noPassword: '无需设置密码。', autoCreate: '首次验证成功后会自动创建账号。',
  status: { invalidEmail: '请填写有效的邮箱地址。', sending: '正在发送验证码…', sent: '验证码已发送，请检查邮箱。', verifying: '正在验证…', google: '正在前往 Google…', incomplete: '登录未完成', success: '登录成功', signingOut: '正在退出…', signedOut: '已退出登录' },
  errors: { network: '网络连接暂时失败，请稍后重试。', rate: '请求太频繁，请稍后再试。', otp: '验证码已失效或不正确，请检查验证码，或重新发送。', email: '请填写有效的邮箱地址。', googleUnavailable: 'Google 登录暂未开通，请使用邮箱验证码。', signup: '当前暂不开放新账号注册，请使用已有账号登录。', smtp: '验证码邮件暂时无法发送，请稍后重试。', pkce: '登录授权已失效，请在当前浏览器重新开始登录。', denied: '已取消 Google 授权，你可以重新登录或使用邮箱验证码。', generic: '登录未完成，请重试。' },
  defaultUser: 'AI Creative Lab 用户',
};
export type AuthMessages = typeof authZh;
const authEn: AuthMessages = {
  close: 'Close account window', account: 'My account', avatar: 'My avatar', method: m => `Signed in with ${m}`,
  methods: { Google: 'Google', email: 'email', account: 'account' },
  kept: 'You’ll stay signed in on this browser and can use your own private cloud assets.', editProfile: 'Edit profile', signOut: 'Sign out',
  menu: { editProfile: 'Edit profile', shuffleAvatar: 'Shuffle avatar', shufflingAvatar: 'Shuffling avatar…' },
  codeTitle: 'Enter your email code', title: 'Sign in to AI Creative Lab', sentTo: 'We sent a code to ', intro: 'Sign in to enter your creative workspace.',
  google: 'Sign in with Google', emailDivider: 'or use an email code', googleOff: 'Google sign-in is not available yet. Please use an email code.',
  notConnected: 'The sign-in service isn’t connected yet. Please contact your administrator.', emailLabel: 'Email address', emailPlaceholder: 'Enter your email', emailOff: 'Email sign-in isn’t available yet. Please try again later.',
  codeLabel: 'Numeric code from the email', codePlaceholder: 'Enter code', changeEmail: 'Use a different email', resendIn: s => `Resend in ${s}s`, resend: 'Resend code',
  spam: 'Didn’t get it? Check your spam folder.', openMail: name => `Open ${name}`, newTab: '(opens in a new tab)', verify: 'Verify and sign in', sendIn: s => `Send again in ${s}s`, send: 'Send email code',
  noPassword: 'No password needed. ', autoCreate: 'Your account is created automatically the first time you verify.',
  status: { invalidEmail: 'Please enter a valid email address.', sending: 'Sending code…', sent: 'Code sent — check your inbox.', verifying: 'Verifying…', google: 'Redirecting to Google…', incomplete: 'Sign-in not completed', success: 'Signed in', signingOut: 'Signing out…', signedOut: 'Signed out' },
  errors: { network: 'Network connection failed. Please try again shortly.', rate: 'Too many requests. Please try again later.', otp: 'That code has expired or is incorrect. Check it, or send a new one.', email: 'Please enter a valid email address.', googleUnavailable: 'Google sign-in is not available yet. Please use an email code.', signup: 'New sign-ups are currently closed. Please sign in with an existing account.', smtp: 'We couldn’t send the code email right now. Please try again shortly.', pkce: 'Your sign-in session expired. Please start again in this browser.', denied: 'Google authorisation was cancelled. You can try again or use an email code.', generic: 'Sign-in didn’t complete. Please try again.' },
  defaultUser: 'AI Creative Lab user',
};
export const AUTH_TEXT: Dict<AuthMessages> = { en: authEn, 'zh-CN': authZh };
