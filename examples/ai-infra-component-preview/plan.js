export const days = [
  {
    id: 'day1', label: 'Day 1', title: '推理服务与压测', hours: '7 小时',
    tasks: [
      { id: 'request-path', time: '0:00–1:00', title: '拆解一次推理请求', description: '从 Prompt 到流式输出，区分 prefill、decode，以及 TTFT 和 TPOT。', required: true },
      { id: 'serve-vllm', time: '1:00–2:30', title: '跑通一个 vLLM 推理服务', description: '启动服务，完成一次流式请求，记录模型、显存和启动参数。', required: true },
      { id: 'benchmark', time: '2:30–4:30', title: '压测 continuous batching', description: '固定输入和输出长度，逐档增加并发，记录吞吐与 p99 延迟。', required: true },
      { id: 'kv-budget', time: '4:30–6:00', title: '计算 KV Cache 显存占用', description: '估算长度和并发对显存的影响，讲清 PagedAttention 管理的是什么。', required: true },
      { id: 'plot', time: '6:00–7:00', title: '画出吞吐–延迟曲线', description: '找出吞吐不再明显增长的档位，标注延迟开始升高的位置。', required: true },
    ],
  },
  {
    id: 'day2', label: 'Day 2', title: '显存、并行与交付', hours: '6 小时',
    tasks: [
      { id: 'parallel', time: '0:00–1:00', title: '并行策略与显存公式', description: 'DP / TP / PP / ZeRO 三阶段各自省什么、通信代价在哪，会算单卡放不下的最小切分。', required: true },
      { id: 'ddp', time: '1:00–2:30', title: '跑一次最小 DDP/FSDP', description: 'nanoGPT 或官方 tutorial，改 batch 看 OOM 与通信占比，理解 all-reduce 何时成为瓶颈。', required: true },
      { id: 'scheduling', time: '2:30–3:30', title: '梳理 GPU 调度与服务编排', description: '画出 K8s GPU 调度、Ray 服务副本和 MIG 分区各自在系统中的位置。', required: false },
      { id: 'cost', time: '3:30–4:30', title: '折算每百万 token 的成本', description: '用实例时价和实测吞吐做成本表，列出并发、长度和利用率假设。', required: true },
      { id: 'demo', time: '4:30–6:00', title: '整理可演示的推理项目', description: '把启动命令、压测步骤、吞吐–延迟曲线和成本表放进同一个 README。', required: true },
    ],
  },
];

export const stages = [
  { id: 'request', title: '请求', term: 'Prompt', bottleneck: '输入与输出长度', detail: '先固定提示词长度、最大输出和并发，再对比不同负载的延迟。' },
  { id: 'scheduler', title: 'Scheduler', term: 'Continuous batching', bottleneck: '排队与批处理', detail: '新请求可以加入正在解码的批次。并发升高时，同时看吞吐、首 token 延迟和排队时间。' },
  { id: 'cache', title: 'KV Cache', term: 'PagedAttention', bottleneck: '显存占用与碎片', detail: 'KV Cache 随序列增长。分页管理让分配更灵活，也能减轻显存碎片。' },
  { id: 'gpu', title: 'GPU', term: 'Prefill / Decode', bottleneck: '算力与 HBM 带宽', detail: 'Prefill 常更偏算力，decode 常更依赖显存带宽。结合实际批量和序列长度看瓶颈。' },
];

export const taskCount = days.reduce((count, day) => count + day.tasks.length, 0);
export const metrics = ['13 小时有效学习', '推理 70% / 训练 30%', '产出 1 个可讲项目'];
