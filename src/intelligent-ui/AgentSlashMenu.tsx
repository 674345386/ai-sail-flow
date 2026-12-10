import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { FolderOpen, Mic, SlidersHorizontal, Snowflake, Sparkles, Trash2, Zap, Cpu } from 'lucide-react';

export type SlashActionId =
  | 'model'
  | 'orchestrator'
  | 'turbo'
  | 'settings'
  | 'assets'
  | 'voice'
  | 'snow'
  | 'clear';

export type SlashActionItem = {
  id: SlashActionId;
  command: string;
  title: string;
  description: string;
  keywords: string;
};

export type AgentSlashMenuHandle = {
  move: (delta: number) => void;
  selectActive: () => boolean;
};

const SLASH_ACTIONS: SlashActionItem[] = [
  { id: 'model', command: '/model', title: 'Switch Model', description: '选择模型或调整推理强度', keywords: 'model gemini claude deepseek effort 模型' },
  { id: 'orchestrator', command: '/orchestrator', title: 'Toggle Orchestrator', description: '开启或关闭多模型协同编排模式', keywords: 'orchestrator route auto 编排' },
  { id: 'turbo', command: '/turbo', title: 'Execution Mode', description: '切换 Turbo / Balanced / Guided / Native 模式', keywords: 'turbo mode adaptation 速度 模式' },
  { id: 'settings', command: '/settings', title: 'Response Settings', description: '打开结果呈现与创作适配面板（回答设置）', keywords: 'settings preferences 回答设置 偏好' },
  { id: 'assets', command: '/assets', title: 'Attach or Browse Assets', description: '添加本地素材或打开素材库', keywords: 'assets upload media file 素材 附件' },
  { id: 'voice', command: '/voice', title: 'Voice Dictation', description: '启动语音听写输入', keywords: 'voice mic speech live 语音 麦克风' },
  { id: 'snow', command: '/snow', title: 'Seasonal Touches', description: '显示或隐藏飘雪与霜花视觉装饰', keywords: 'snow frost seasonal winter 飘雪 季节' },
  { id: 'clear', command: '/clear', title: 'Clear Draft', description: '清空当前草稿与已挂载技能', keywords: 'clear reset draft 清空' },
];

function ActionIcon({ id }: { id: SlashActionId }) {
  switch (id) {
    case 'model': return <Cpu size={14} aria-hidden="true" />;
    case 'orchestrator': return <Sparkles size={14} aria-hidden="true" />;
    case 'turbo': return <Zap size={14} aria-hidden="true" />;
    case 'settings': return <SlidersHorizontal size={14} aria-hidden="true" />;
    case 'assets': return <FolderOpen size={14} aria-hidden="true" />;
    case 'voice': return <Mic size={14} aria-hidden="true" />;
    case 'snow': return <Snowflake size={14} aria-hidden="true" />;
    case 'clear': return <Trash2 size={14} aria-hidden="true" />;
  }
}

export const AgentSlashMenu = forwardRef<AgentSlashMenuHandle, {
  open: boolean;
  query: string;
  seasonalSnow: boolean;
  orchestratorEnabled: boolean;
  onSelect: (actionId: SlashActionId) => void;
}>(function AgentSlashMenu({ open, query, seasonalSnow, orchestratorEnabled, onSelect }, ref) {
  const [activeIndex, setActiveIndex] = useState(0);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SLASH_ACTIONS;
    return SLASH_ACTIONS.filter(item =>
      `${item.command} ${item.title} ${item.description} ${item.keywords}`.toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useImperativeHandle(ref, () => ({
    move(delta: number) {
      if (!items.length) return;
      setActiveIndex(prev => (prev + delta + items.length) % items.length);
    },
    selectActive() {
      const target = items[activeIndex];
      if (!target) return false;
      onSelect(target.id);
      return true;
    },
  }), [items, activeIndex, onSelect]);

  if (!open) return null;

  return (
    <div className="iua-slash-popover" role="listbox" aria-label="快捷斜杠指令">
      <div className="iua-slash-head">
        <span>Actions</span>
        {query && <small>/{query}</small>}
      </div>
      <div className="iua-slash-list">
        {items.length === 0 ? (
          <div className="iua-slash-empty">没有匹配 “/{query}” 的快捷指令</div>
        ) : (
          items.map((item, idx) => {
            const statusTag =
              item.id === 'snow' ? (seasonalSnow ? 'On' : 'Off')
                : item.id === 'orchestrator' ? (orchestratorEnabled ? 'On' : 'Off')
                  : null;
            return (
              <button
                type="button"
                key={item.id}
                role="option"
                aria-selected={activeIndex === idx}
                className={`iua-slash-item${activeIndex === idx ? ' is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={e => {
                  e.preventDefault();
                  onSelect(item.id);
                }}
              >
                <span className="iua-slash-icon"><ActionIcon id={item.id} /></span>
                <span className="iua-slash-copy">
                  <strong>{item.command} <small>{item.title}</small></strong>
                  <span>{item.description}</span>
                </span>
                {statusTag && <em className={`iua-slash-badge${statusTag === 'On' ? ' is-on' : ''}`}>{statusTag}</em>}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
});
