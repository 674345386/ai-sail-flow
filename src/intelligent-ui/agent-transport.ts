const preparing = { 'zh-CN': '正在准备请求', en: 'Preparing request' };
const waiting = { 'zh-CN': '等待响应', en: 'Waiting for a response' };

const preparationSteps = new Set([
  '已接收请求',
  '正在初始化会话…',
  '正在启动创作 Agent…',
  '正在连接创作 Agent…',
  '正在准备本轮请求…',
  '正在读取模型配置…',
  '正在创建会话…',
  '正在恢复会话…',
  '正在提交本轮请求…',
  '正在发送补充指令…',
]);

export function agentTransportPhase(label?: string) {
  if (label === '正在等待 Agent 响应…') return waiting;
  if (label && preparationSteps.has(label)) return preparing;
}
