import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Archive, ArrowUp, AudioLines, BookOpen, ChevronDown, Ellipsis, Film, Folder,
  FolderOpen, Gauge, ImagePlus, Images, Layers, LayoutGrid, Maximize2, Mic,
  PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, SlidersHorizontal,
  Snowflake, Sparkles, SquareTerminal, Activity,
} from 'lucide-react';
import { BloubAvatar } from './src/bloub/BloubAvatar';
import { normalizeBloubConfig, readStoredBloubConfig, type BloubAvatarConfig } from './src/bloub/bloubConfig';
import { COLOR_BY_ID } from './src/bloub/bot/skins';
import { AgentSeasonalSnow, SidebarSeasonalSnow } from './src/intelligent-ui/AgentSeasonalSnow';

const layouts = [
  { id: 'float', name: '悬浮迎接', size: 76, reaction: 'wink' },
  { id: 'inline', name: '并排问候', size: 52, reaction: 'wide' },
  { id: 'peek', name: '探头陪伴', size: 78, reaction: 'wink' },
  { id: 'orbit', name: '星环漫游', size: 78, reaction: 'burst' },
] as const;
type Layout = typeof layouts[number];
const fallback: BloubAvatarConfig = { shape: 'squircle', color: 'encre', expression: 'neutre' };
const presets: BloubAvatarConfig[] = [
  fallback, { shape: 'galet', color: 'bleu', expression: 'curieux' },
  { shape: 'nuage', color: 'orange', expression: 'heureux' },
  { shape: 'goutte', color: 'turquoise', expression: 'attentif' },
];
const starters = [
  { icon: Film, text: '拆解一条参考视频的分镜、节奏与镜头语言' },
  { icon: ImagePlus, text: '为产品生成一组 4K 电商场景主图并对比构图' },
  { icon: Sparkles, text: '基于素材库批量规划一组短视频分镜与提示词' },
];

function currentView() {
  const id = location.hash.slice(1);
  return layouts.some(layout => layout.id === id) ? id : 'compare';
}

function OriginalSailMark({ width = 24, height = 15 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="-12 144 371 226" fill="currentColor" fillRule="evenodd" aria-hidden="true">
      <path d="M0.0,356.0 L74.6,156.0 L97.4,156.0 L172.0,356.0 L144.5,356.0 L120.7,292.2 L51.3,292.2 L27.5,356.0 Z M57.5,275.8 L114.5,275.8 L86.0,199.3 Z" />
      <path d="M196.0,156.0 L224.6,156.0 L224.6,356.0 L196.0,356.0 Z" />
      <path d="M238.1,156.0 Q308.1,243.7 346.6,349.0 Q297.8,358.0 238.1,356.0 Z M281.71,219.00 L260.96,231.82 L264.64,237.78 L285.39,224.96 Z M314.37,276.76 L276.45,295.46 L279.55,301.74 L317.47,283.04 Z" />
    </svg>
  );
}

function Sidebar({ avatar, snow, close }: { avatar: BloubAvatarConfig; snow: boolean; close: () => void }) {
  return <aside>
    <header>
      <OriginalSailMark width={20} height={13} /> AI Creative Lab
      <button onClick={close} title="收起侧栏"><PanelLeftClose size={16} /></button>
    </header>
    <div className="side-list">
      <div><Plus />新建会话</div><div><Images />所有媒体</div><div><Layers />素材库</div>
      <div><Activity />任务进度</div><div><SquareTerminal />Langfuse 后台</div><div><BookOpen />Research</div>
      <div className="section">工作空间<Search /><Plus /></div>
      <div><Folder />默认项目</div><div><FolderOpen />22</div>
      <section>{['新会话', 'New session', '新会话', 'New session', '上海明天天气', 'New session', 'deepinfer是什么', '参考图片，萃取学习它的画图风格'].map((text, i) => <div key={i}>{text}</div>)}<div><Ellipsis />更多</div></section>
      <div><Folder />news</div>
    </div>
    <div className="archive"><Archive />已归档创意<small>43</small></div>
    <footer><Settings />设置<BloubAvatar {...avatar} size={24} followPointer ambient="subtle" /></footer>
    {snow && <SidebarSeasonalSnow />}
  </aside>;
}

function Mascot({ layout, avatar, typing }: { layout: Layout; avatar: BloubAvatarConfig; typing: boolean }) {
  const [reacting, setReacting] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function greet() {
    clearTimeout(timer.current);
    setReacting(true);
    timer.current = window.setTimeout(() => setReacting(false), 1450);
  }
  const color = COLOR_BY_ID.get(avatar.color)?.hex;
  return <button className="mascot" data-reacting={reacting} style={{ '--ink': color } as CSSProperties}
    title="点击头像打个招呼" aria-label="和头像打招呼" onClick={greet}>
    {layout.id === 'orbit' && <span className="saturn" aria-hidden="true">
      <span className="ring back" /><span className="ring front" />
      <span className="track"><i /><i /></span><i className="star" /><i className="star" />
    </span>}
    <span className="head">
      <BloubAvatar {...avatar} followPointer ambient="subtle" size={104}
        state={reacting ? layout.reaction : typing ? 'wide' : 'idle'} />
    </span>
    {layout.id === 'peek' && <><i className="paw left" /><i className="paw right" /></>}
  </button>;
}

type StageProps = {
  layout: Layout; avatar: BloubAvatarConfig; scale: number; snow: boolean;
  task: boolean; setTask: (value: boolean) => void; open?: () => void;
};

function Stage({ layout, avatar, scale, snow, task, setTask, open }: StageProps) {
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const style = { '--base': layout.size * scale + 'px' } as CSSProperties;
  return <section className={'scene ' + layout.id} style={style} data-focus={focused}>
    {open && <button className="expand" onClick={open}>
      <strong>{layouts.indexOf(layout) + 1}</strong>{layout.name}<Maximize2 size={13}/>
    </button>}
    <div className="content">
      <div className="hero">
        <Mascot layout={layout} avatar={avatar} typing={focused} />
        <h1>{task ? '今天想开启什么创作？' : '今天想聊点什么？'}</h1>
      </div>
      <div className="composer">
        {snow && <AgentSeasonalSnow />}
        <textarea rows={1} aria-label="预览输入框" ref={input} value={draft}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onChange={event => setDraft(event.target.value)} placeholder="Ask anything, @ to mention, / for actions" />
        <div className="tools">
          <Plus size={18} />
          <span className="model">Orchestrator <span>DeepSeek-V4.1-Flash-1017 High</span></span>
          <Gauge className="gauge" /><ChevronDown />
          <span className="kit"><LayoutGrid size={14} />Intelligent UI<i /></span>
          <span className="meter" /><Mic />
          <span className="voice">{draft ? <ArrowUp size={17}/> : <AudioLines size={16}/>}</span>
        </div>
      </div>
      {!open && <>
        <div className="modes">
          <button aria-pressed={!task} onClick={() => setTask(false)}>Chat</button>
          <button aria-pressed={task} onClick={() => setTask(true)}>Task</button>
        </div>
        <div className="starters">{starters.map(({ text, icon: Icon }) =>
          <button key={text} onClick={() => { setDraft(text); input.current?.focus(); }}><Icon size={16}/>{text}</button>
        )}</div>
      </>}
    </div>
  </section>;
}

function Preview() {
  const [view, setView] = useState(currentView);
  const [sidebar, setSidebar] = useState(true);
  const [snow, setSnow] = useState(true);
  const [task, setTask] = useState(true);
  const [settings, setSettings] = useState(false);
  const [profile, setProfile] = useState(() => readStoredBloubConfig() ?? fallback);
  const [custom, setCustom] = useState<BloubAvatarConfig | null>(null);
  const [scale, setScale] = useState(100);
  const avatar = custom ?? profile;
  const panel = useRef<HTMLDivElement>(null);
  const compare = view === 'compare';
  const selected = layouts.find(layout => layout.id === view);

  useEffect(() => {
    if (import.meta.env.DEV) {
      import('./src/auth').then(async ({ supabase }) => {
        if (!supabase) return;
        const { data } = await supabase.auth.getSession();
        const config = normalizeBloubConfig(data.session?.user.user_metadata.avatar_bloub);
        if (config) setProfile(config);
      }).catch(() => {});
    }
    function sync() { setView(currentView()); }
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') { setSettings(false); return; }
      if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
      if (/^[0-4]$/.test(event.key)) location.hash = layouts[Number(event.key) - 1]?.id ?? 'compare';
    }
    function dismiss(event: PointerEvent) {
      if (!panel.current?.contains(event.target as Node)) setSettings(false);
    }
    window.addEventListener('hashchange', sync);
    window.addEventListener('keydown', key);
    document.addEventListener('pointerdown', dismiss);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, []);

  const stageProps = { task, setTask, snow, avatar, scale: scale / 100 };
  return <>
    {!compare && sidebar && <Sidebar avatar={avatar} snow={snow} close={() => setSidebar(false)} />}
    <main className={compare ? 'compare' : 'single'}>
      <header className="toolbar">
        {compare ? <h2><OriginalSailMark width={22} height={14} />AI Creative Lab<span>动态头像预览</span></h2> :
          !sidebar && <button className="restore" onClick={() => setSidebar(true)} title="展开侧栏"><PanelLeftOpen size={16}/></button>}
        <div className="options" ref={panel}>
          <button className="control" aria-pressed={snow} onClick={() => setSnow(!snow)} title={snow ? '关闭飘雪' : '开启飘雪'}><Snowflake size={16}/></button>
          <button className="control" aria-expanded={settings} onClick={() => setSettings(!settings)}><SlidersHorizontal size={15}/>调节头像</button>
          {settings && <div className="popover">
            <div>头像大小<output>{scale}%</output></div>
            <input aria-label="头像大小" type="range" min={75} max={120} step={5} value={scale} onChange={e => setScale(Number(e.target.value))} />
            <div>试试其他形象<button onClick={() => { setCustom(null); setScale(100); }}>还原</button></div>
            <div className="presets">{presets.map(item => <button aria-pressed={item.shape === avatar.shape && item.color === avatar.color}
              key={item.color} aria-label={item.color} onClick={() => setCustom(item)}>
              <BloubAvatar {...item} size={32} frozenAt={0} />
            </button>)}</div>
          </div>}
        </div>
      </header>
      {selected ? <Stage key={selected.id} layout={selected} {...stageProps} /> :
        <div className="grid">{layouts.map(layout => <Stage key={layout.id} layout={layout} {...stageProps} open={() => { location.hash = layout.id; }} />)}</div>}
      <div className="dock-wrap">
        <nav aria-label="切换头像布局">
          <a href="#compare" aria-current={compare ? 'page' : undefined} title="四案对比 · 0"><LayoutGrid size={15}/><span>对比</span></a>
          {layouts.map(({id, name}, i) => <a key={id} href={'#' + id} aria-current={id === view ? 'page' : undefined} title={name}>
            <b>{i + 1}</b><span>{name}</span>
          </a>)}
        </nav>
        <div className="tip">移动鼠标或点击头像试试<span>按 1–4 切换方案，0 对比</span></div>
      </div>
    </main>
  </>;
}

createRoot(document.getElementById('root')!).render(<Preview />);
