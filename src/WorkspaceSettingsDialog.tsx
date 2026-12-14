import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ChevronDown,
  Clapperboard,
  Cpu,
  ImagePlus,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { DEFAULT_IMAGE_MODEL, IMAGE_MODELS } from '../shared/image-generation-options';
import { authDisplayName, authEmail } from './auth';
import { BloubAvatar } from './bloub/BloubAvatar';
import type { BloubAvatarConfig } from './bloub/bloubConfig';
import { LanguageSwitch } from './i18n';
import {
  CONVERSATION_WIDTH_OPTIONS,
  useChatLayoutPreferences,
} from './chatLayoutPreferences';
import {
  AGENT_SURFACE_DEFAULTS,
  AGENT_THEME_CONFIG,
  AGENT_THEME_FONTS,
  AGENT_THEME_REGIONS,
  AGENT_THEME_REGION_IDS,
  agentRegionMode,
  agentRegionUsesBackground,
  type AgentRegionPreferences,
  type AgentSurfacePreferences,
  type AgentThemeFont,
  type AgentThemeRegion,
  type ThemeMode,
} from './intelligent-ui/theme';
import type { AgentThemeController } from './intelligent-ui/useAgentTheme';
import InviteAdminPanel from './InviteAdminPanel';
import './workspace-settings.css';

export type SettingsTab = 'general' | 'appearance' | 'concurrency' | 'models' | 'invites';

export interface WorkspaceSettingsStatus {
  imageGeneration?: { configured: boolean; baseUrl: string; model: string; models: string[] };
  concurrency?: { projectImageConcurrency: number; projectVideoConcurrency: number; globalVideoConcurrency: number };
  keyframeStorage?: { configured: boolean; url: string; bucket: string };
  videoGeneration: { configured: boolean };
  minimaxVideoGeneration?: { configured: boolean; endpoint?: string };
}

export interface ModelConnectionPayload {
  imageApiKey: string;
  imageBaseUrl: string;
  imageModel: string;
  minimaxApiKey: string;
  minimaxBaseUrl: string;
  omniApiKey: string;
  storageUrl: string;
  storageKey: string;
  storageBucket: string;
}

const SURFACE_CONTROLS = [
  { key: 'gray', label: '灰度', max: 100, unit: '%' },
  { key: 'opacity', label: '不透明度', max: 100, unit: '%' },
  { key: 'blur', label: '背景模糊', max: 32, unit: 'px' },
] as const;

const TABS: {
  id: SettingsTab;
  label: string;
  keywords: string;
  title: string;
  description: string;
}[] = [
  {
    id: 'general',
    label: '通用',
    keywords: '通用 语言 language 视频拆解 本地存储 general',
    title: '通用',
    description: '配置界面语言、视频拆解策略与本地工作空间信息。',
  },
  {
    id: 'appearance',
    label: '外观',
    keywords: '外观 主题 颜色 字体 侧边栏 背景 磨砂 灰度 对话布局 宽度 窄 默认 宽 铺满 上下文 额度 指示器 theme appearance font color dark light chat layout width context quota',
    title: '外观',
    description: '配置工作台视觉主题、区域质感、字体与对话布局偏好。',
  },
  {
    id: 'concurrency',
    label: '并行生成',
    keywords: '并行 并发 性能 生图 视频 上限 concurrency performance',
    title: '并行生成',
    description: '控制同一创意下同时生成图片与视频片段的并发上限（立即生效并持久化保存）。',
  },
  {
    id: 'models',
    label: '模型与连接',
    keywords: '模型 连接 图片 视频 minimax omni 存储 models',
    title: '模型与连接',
    description: '管理图片生成渠道、视频生成引擎以及参考素材私有存储。',
  },
  {
    id: 'invites',
    label: '邀请码管理',
    keywords: '邀请码 门禁 内测 访问 权限 invite code access beta admin',
    title: '邀请码管理',
    description: '生成限次或限时邀请码、复制专属邀请链接，以及管理已发放邀请码状态。',
  },
];

function RegionAppearanceRow({
  region,
  settings,
  themeLabel,
  defaultTextColor,
  backgroundEnabled,
  backgroundControlsOpen,
  onOpenBackgroundControls,
  onChange,
}: {
  region: AgentThemeRegion;
  settings: AgentRegionPreferences;
  themeLabel: string | undefined;
  defaultTextColor: string;
  backgroundEnabled: boolean;
  backgroundControlsOpen: boolean;
  onOpenBackgroundControls: () => void;
  onChange: (patch: Partial<AgentRegionPreferences>) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const colorId = useId();
  const surface = settings.surface;
  const updateSurface = (patch: Partial<AgentSurfacePreferences>) => onChange({ surface: { ...surface, ...patch } });

  return (
    <div className={`ws-region-block${expanded ? ' is-open' : ''}`}>
      <button
        type="button"
        className="ws-region-summary"
        aria-expanded={expanded}
        onClick={() => setExpanded(v => !v)}
      >
        <span className="ws-row-copy">
          <strong>{AGENT_THEME_REGIONS[region]}</strong>
          <small>
            {themeLabel || '默认'} · {AGENT_THEME_FONTS[settings.font]}
            {surface.enabled ? ' · 灰色面板' : ''}
            {backgroundEnabled ? ' · 动态背景' : ''}
          </small>
        </span>
        <ChevronDown size={15} aria-hidden="true" className="ws-region-chevron" />
      </button>

      {expanded && (
        <div className="ws-region-detail">
          <div className="ws-subrow">
            <span>区域主题</span>
            <select
              className="ws-select"
              value={settings.mode ?? ''}
              onChange={event => onChange({ mode: (event.target.value || null) as ThemeMode | null })}
            >
              {(region === 'sidebar' || region === 'composer') && <option value="">跟随聊天框</option>}
              {AGENT_THEME_CONFIG.modes.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <div className="ws-subrow">
            <span>字体</span>
            <select
              className="ws-select"
              value={settings.font}
              onChange={event => onChange({ font: event.target.value as AgentThemeFont })}
            >
              {Object.entries(AGENT_THEME_FONTS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <div className="ws-subrow">
            <label htmlFor={colorId}>文字颜色</label>
            <div className="ws-color-pill">
              <input
                id={colorId}
                type="color"
                value={settings.textColor || defaultTextColor}
                onChange={event => onChange({ textColor: event.target.value })}
              />
              <span>{settings.textColor?.toUpperCase() || '自动'}</span>
              <button
                type="button"
                className="ws-icon-reset"
                title="恢复自动颜色"
                aria-label="恢复自动颜色"
                disabled={!settings.textColor}
                onClick={() => onChange({ textColor: null })}
              >
                <RotateCcw size={12} />
              </button>
            </div>
          </div>

          <div className="ws-subrow">
            <span>灰色面板质感</span>
            <div className="ws-inline-controls">
              <button
                type="button"
                className="ws-btn-subtle"
                onClick={() => onChange({ surface: { ...AGENT_SURFACE_DEFAULTS[region], enabled: true } })}
              >
                参考图灰色
              </button>
              <label className="ws-switch">
                <input
                  type="checkbox"
                  checked={surface.enabled}
                  onChange={event => updateSurface({ enabled: event.target.checked })}
                />
                <span className="ws-switch-track" />
              </label>
            </div>
          </div>

          {surface.enabled && (
            <div className="ws-sliders">
              {SURFACE_CONTROLS.map(({ key, label, max, unit }) => (
                <label className="ws-slider-row" key={key}>
                  <span>{label}</span>
                  <input
                    type="range"
                    min={0}
                    max={max}
                    step={1}
                    value={surface[key]}
                    aria-label={label}
                    onChange={event => updateSurface({ [key]: Number(event.target.value) })}
                  />
                  <output>{surface[key]}{unit}</output>
                </label>
              ))}
            </div>
          )}

          <div className="ws-subrow">
            <span>应用 Background 动态背景</span>
            <div className="ws-inline-controls">
              <button
                type="button"
                className="ws-btn-subtle"
                aria-controls="agent-background-controls"
                aria-expanded={backgroundControlsOpen}
                onClick={onOpenBackgroundControls}
              >
                <Palette size={13} aria-hidden="true" />
                <span>打开调色板</span>
              </button>
              <label className="ws-switch">
                <input
                  type="checkbox"
                  checked={backgroundEnabled}
                  onChange={event => onChange({ workspaceBackground: event.target.checked })}
                />
                <span className="ws-switch-track" />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WorkspaceSettingsDialog({
  open,
  initialTab = 'general',
  uiTheme = 'light',
  user,
  avatarUrl,
  bloub,
  agentTheme,
  backgroundControlsOpen,
  status,
  busy,
  onClose,
  onOpenBackgroundControls,
  onEditProfile,
  onSaveConcurrency,
  onSaveModels,
}: {
  open: boolean;
  initialTab?: SettingsTab;
  uiTheme?: 'light' | 'dark';
  user: User | null;
  avatarUrl: string;
  bloub?: BloubAvatarConfig | null;
  agentTheme: AgentThemeController;
  backgroundControlsOpen: boolean;
  status: WorkspaceSettingsStatus;
  busy: boolean;
  onClose: () => void;
  onOpenBackgroundControls: () => void;
  onEditProfile: () => void;
  onSaveConcurrency: (next: { projectImageConcurrency: number; projectVideoConcurrency: number; globalVideoConcurrency: number }) => void;
  onSaveModels: (payload: ModelConnectionPayload) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [search, setSearch] = useState('');
  const [saveThemeState, setSaveThemeState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const chatLayout = useChatLayoutPreferences();

  const [projectImageConcurrency, setProjectImageConcurrency] = useState(status.concurrency?.projectImageConcurrency ?? 5);
  const [projectVideoConcurrency, setProjectVideoConcurrency] = useState(status.concurrency?.projectVideoConcurrency ?? 5);
  const [globalVideoConcurrency, setGlobalVideoConcurrency] = useState(status.concurrency?.globalVideoConcurrency ?? 8);

  const [imageApiKey, setImageApiKey] = useState('');
  const [imageBaseUrl, setImageBaseUrl] = useState('');
  const [imageModel, setImageModel] = useState('');
  const [minimaxApiKey, setMinimaxApiKey] = useState('');
  const [minimaxBaseUrl, setMinimaxBaseUrl] = useState('');
  const [omniApiKey, setOmniApiKey] = useState('');
  const [storageUrl, setStorageUrl] = useState('');
  const [storageKey, setStorageKey] = useState('');
  const [storageBucket, setStorageBucket] = useState('');

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setSearch('');
    setProjectImageConcurrency(status.concurrency?.projectImageConcurrency ?? 5);
    setProjectVideoConcurrency(status.concurrency?.projectVideoConcurrency ?? 5);
    setGlobalVideoConcurrency(status.concurrency?.globalVideoConcurrency ?? 8);
    setImageApiKey('');
    setImageBaseUrl('');
    setImageModel('');
    setMinimaxApiKey('');
    setMinimaxBaseUrl('');
    setOmniApiKey('');
    setStorageUrl('');
    setStorageKey('');
    setStorageBucket('');
    setSaveThemeState('idle');
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    return () => {
      if (el?.open) el.close();
    };
  }, [open, initialTab, status.concurrency?.globalVideoConcurrency, status.concurrency?.projectImageConcurrency, status.concurrency?.projectVideoConcurrency]);

  const filteredTabs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return TABS;
    return TABS.filter(tab => tab.label.toLowerCase().includes(q) || tab.keywords.toLowerCase().includes(q));
  }, [search]);

  useEffect(() => {
    if (filteredTabs.length > 0 && !filteredTabs.some(tab => tab.id === activeTab)) {
      setActiveTab(filteredTabs[0]!.id);
    }
  }, [filteredTabs, activeTab]);

  if (!open) return null;

  const currentTab = TABS.find(t => t.id === activeTab) || TABS[0]!;
  const { preferences, saveDefaults } = agentTheme;
  const chatMode = agentRegionMode(preferences, 'chat');
  const combinedTheme = AGENT_THEME_REGION_IDS.every(region => agentRegionMode(preferences, region) === chatMode) ? chatMode : 'custom';

  const displayName = user ? (authDisplayName(user) || authEmail(user) || '本地用户') : '本地工作台';
  const email = user ? authEmail(user) : '离线 / 本机模式';

  const canSaveModels = !(
    imageApiKey.trim().length < 16
    && !imageModel
    && minimaxApiKey.trim().length < 16
    && !minimaxBaseUrl.trim()
    && omniApiKey.trim().length < 16
    && storageKey.trim().length < 16
  );

  const handleSaveThemeDefaults = async () => {
    if (!saveDefaults || saveThemeState === 'saving') return;
    setSaveThemeState('saving');
    try {
      await saveDefaults();
      setSaveThemeState('saved');
    } catch {
      setSaveThemeState('error');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="ws-dialog"
      data-ws-theme={uiTheme}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ws-shell">
        <aside className="ws-rail" aria-label="设置导航">
          <div className="ws-search-wrap">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="搜索设置"
              aria-label="搜索设置"
            />
          </div>

          <div className="ws-rail-group">
            <div className="ws-rail-heading">设置</div>
            <nav className="ws-rail-nav">
              {filteredTabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  className={`ws-rail-item${activeTab === tab.id ? ' is-active' : ''}`}
                  aria-current={activeTab === tab.id ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
              {filteredTabs.length === 0 && (
                <div className="ws-rail-empty">无匹配设置项</div>
              )}
            </nav>
          </div>

          <div className="ws-rail-footer">
            <button
              type="button"
              className="ws-rail-profile"
              disabled={!user}
              title={user ? '编辑个人资料' : '当前为本地工作台'}
              onClick={() => {
                if (!user) return;
                onClose();
                onEditProfile();
              }}
            >
              <span className="ws-rail-avatar">
                {bloub ? (
                  <BloubAvatar
                    size={28}
                    shape={bloub.shape}
                    color={bloub.color}
                    expression={bloub.expression}
                    followPointer
                    ambient="subtle"
                  />
                ) : avatarUrl ? (
                  <img src={avatarUrl} alt="" />
                ) : (
                  <SlidersHorizontal size={14} aria-hidden="true" />
                )}
              </span>
              <span className="ws-rail-identity">
                <strong>{displayName}</strong>
                <small>{email}</small>
              </span>
            </button>
          </div>
        </aside>

        <section className="ws-content" aria-labelledby="ws-section-title">
          <header className="ws-content-head">
            <div>
              <h2 id="ws-section-title">{currentTab.title}</h2>
              <p>{currentTab.description}</p>
            </div>
            <button type="button" className="ws-close-btn" aria-label="关闭设置" onClick={onClose}>
              <X size={16} />
            </button>
          </header>

          <div className="ws-content-body">
            {activeTab === 'general' && (
              <>
                <div className="ws-group">
                  <h3>偏好</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>界面语言</strong>
                        <small>切换工作台与落地页的显示语言。</small>
                      </div>
                      <LanguageSwitch />
                    </div>
                  </div>
                </div>

                <div className="ws-group">
                  <h3>工作流与存储</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>视频拆解模型</strong>
                        <small>跟随当前创意的 Agent，在对话底部的模型菜单中切换；参考视频在本地抽帧后分析。</small>
                      </div>
                      <span className="ws-badge">跟随 Agent</span>
                    </div>
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>数据存储位置</strong>
                        <small>工作空间、会话记录与创意资料均保存在本机。</small>
                      </div>
                      <span className="ws-badge ws-badge-subtle">
                        <ShieldCheck size={13} aria-hidden="true" />
                        <span>本机保存</span>
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'appearance' && (
              <>
                <div className="ws-group">
                  <h3>主题</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>快速切换</strong>
                        <small>在跟随系统、Studio 浅色与中性深色之间切换。</small>
                      </div>
                      <div className="ws-segmented" role="group" aria-label="快速切换主题">
                        <button
                          type="button"
                          className={combinedTheme === 'system' ? 'is-active' : ''}
                          title="跟随系统"
                          onClick={() => agentTheme.setTheme('system')}
                        >
                          <Monitor size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={combinedTheme === 'studio-white' || combinedTheme === 'light' ? 'is-active' : ''}
                          title="Studio 白色"
                          onClick={() => agentTheme.setTheme('studio-white')}
                        >
                          <Sun size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={combinedTheme === 'dark' ? 'is-active' : ''}
                          title="中性深色"
                          onClick={() => agentTheme.setTheme('dark')}
                        >
                          <Moon size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>整体预设</strong>
                        <small>选择完整的视觉预设方案。</small>
                      </div>
                      <select
                        className="ws-select"
                        value={combinedTheme}
                        onChange={event => agentTheme.setTheme(event.target.value as ThemeMode)}
                      >
                        {combinedTheme === 'custom' && <option value="custom" disabled>按区域自定义</option>}
                        {AGENT_THEME_CONFIG.modes.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>动态背景调色板</strong>
                        <small>自定义工作台全局动态背景色与氛围参数。</small>
                      </div>
                      <button
                        type="button"
                        className="ws-btn-subtle"
                        onClick={() => {
                          onClose();
                          onOpenBackgroundControls();
                        }}
                      >
                        <Palette size={13} aria-hidden="true" />
                        <span>打开调色板</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="ws-group">
                  <h3>分区域微调</h3>
                  <div className="ws-card ws-card-regions">
                    {AGENT_THEME_REGION_IDS.map(region => (
                      <RegionAppearanceRow
                        key={region}
                        region={region}
                        settings={preferences.regions[region]}
                        themeLabel={AGENT_THEME_CONFIG.modes.find(mode => mode.value === agentRegionMode(preferences, region))?.label}
                        defaultTextColor={agentTheme.defaultTextColor(region)}
                        backgroundEnabled={agentRegionUsesBackground(preferences, region)}
                        backgroundControlsOpen={backgroundControlsOpen}
                        onChange={patch => agentTheme.setRegion(region, patch)}
                        onOpenBackgroundControls={() => {
                          onClose();
                          agentTheme.setRegion(region, { workspaceBackground: true });
                          onOpenBackgroundControls();
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="ws-group">
                  <h3>对话布局</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>对话宽度</strong>
                        <small>配置对话面板内容区域的最大宽度。</small>
                      </div>
                      <div className="ws-segmented ws-segmented-text" role="group" aria-label="对话宽度">
                        {CONVERSATION_WIDTH_OPTIONS.map(option => (
                          <button
                            key={option.value}
                            type="button"
                            className={chatLayout.preferences.conversationWidth === option.value ? 'is-active' : ''}
                            aria-pressed={chatLayout.preferences.conversationWidth === option.value}
                            onClick={() => chatLayout.update({ conversationWidth: option.value })}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>上下文与用量指示器</strong>
                        <small>在发送按钮旁显示上下文窗口占用比例，点击可查看明细与模型配额。</small>
                      </div>
                      <label className="ws-switch">
                        <input
                          type="checkbox"
                          checked={chatLayout.preferences.showContextIndicator}
                          onChange={event => chatLayout.update({ showContextIndicator: event.target.checked })}
                        />
                        <span className="ws-switch-track" />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="ws-group">
                  <h3>默认配置</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>恢复默认外观</strong>
                        <small>将所有区域的主题、字体、面板质感与对话布局重置为初始状态。</small>
                      </div>
                      <button type="button" className="ws-btn-subtle" onClick={() => { agentTheme.resetTheme(); chatLayout.reset(); }}>
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>恢复默认</span>
                      </button>
                    </div>
                    {saveDefaults && (
                      <div className="ws-row">
                        <div className="ws-row-copy">
                          <strong>保存为项目默认主题</strong>
                          <small>
                            {saveThemeState === 'saved'
                              ? '已写入项目默认主题配置。'
                              : saveThemeState === 'error'
                                ? '保存失败，请稍后重试。'
                                : '将当前外观写入项目默认配置，新建会话自动沿用。'}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="ws-btn-primary"
                          disabled={saveThemeState === 'saving'}
                          onClick={() => void handleSaveThemeDefaults()}
                        >
                          {saveThemeState === 'saving' ? '保存中…' : '保存默认'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'concurrency' && (
              <div className="ws-group">
                <h3>任务并发上限</h3>
                <div className="ws-card">
                  <div className="ws-row">
                    <div className="ws-row-copy">
                      <strong>生图并行数</strong>
                      <small>单个创意内同时并发执行的图片生成任务数（1–20）。</small>
                    </div>
                    <input
                      className="ws-number"
                      type="number"
                      min={1}
                      max={20}
                      value={projectImageConcurrency}
                      onChange={e => setProjectImageConcurrency(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                    />
                  </div>
                  <div className="ws-row">
                    <div className="ws-row-copy">
                      <strong>视频并行数</strong>
                      <small>单个创意内同时并发执行的视频生成任务数（1–20）。</small>
                    </div>
                    <input
                      className="ws-number"
                      type="number"
                      min={1}
                      max={20}
                      value={projectVideoConcurrency}
                      onChange={e => {
                        const next = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                        setProjectVideoConcurrency(next);
                        if (globalVideoConcurrency < next) setGlobalVideoConcurrency(next);
                      }}
                    />
                  </div>
                  <div className="ws-row">
                    <div className="ws-row-copy">
                      <strong>全局视频上限</strong>
                      <small>跨所有创意共享的视频并发上限，不低于单创意视频并行数。</small>
                    </div>
                    <input
                      className="ws-number"
                      type="number"
                      min={projectVideoConcurrency}
                      max={20}
                      value={globalVideoConcurrency}
                      onChange={e => setGlobalVideoConcurrency(Math.max(projectVideoConcurrency, Math.min(20, Number(e.target.value) || projectVideoConcurrency)))}
                    />
                  </div>
                </div>
                <div className="ws-actions-bar">
                  <button
                    type="button"
                    className="ws-btn-primary"
                    disabled={busy}
                    onClick={() => onSaveConcurrency({ projectImageConcurrency, projectVideoConcurrency, globalVideoConcurrency })}
                  >
                    保存并行配置
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'models' && (
              <>
                <div className="ws-group">
                  <h3>图片生成</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong className="ws-inline-title">
                          <ImagePlus size={14} aria-hidden="true" />
                          <span>创作素材与关键帧</span>
                        </strong>
                        <small>当前模型：{status.imageGeneration?.model || DEFAULT_IMAGE_MODEL}</small>
                      </div>
                      <span className={`ws-badge${status.imageGeneration?.configured ? ' is-ok' : ''}`}>
                        {status.imageGeneration?.configured ? '已配置' : '待连接'}
                      </span>
                    </div>
                    <div className="ws-field-row">
                      <label>渠道密钥</label>
                      <input
                        className="ws-input"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={status.imageGeneration?.configured ? '已配置，更新时再填写' : '输入图片渠道密钥'}
                        value={imageApiKey}
                        onChange={e => setImageApiKey(e.target.value)}
                      />
                    </div>
                    <div className="ws-field-row">
                      <label>接口地址</label>
                      <input
                        className="ws-input"
                        type="url"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={status.imageGeneration?.baseUrl || '输入图片接口地址'}
                        value={imageBaseUrl}
                        onChange={e => setImageBaseUrl(e.target.value)}
                      />
                    </div>
                    <div className="ws-field-row">
                      <label>默认图片模型</label>
                      <select
                        className="ws-select"
                        value={imageModel || status.imageGeneration?.model || DEFAULT_IMAGE_MODEL}
                        onChange={e => setImageModel(e.target.value)}
                      >
                        {(status.imageGeneration?.models || IMAGE_MODELS).map(model => (
                          <option key={model} value={model}>{model}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="ws-group">
                  <h3>视频生成引擎</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong className="ws-inline-title">
                          <Clapperboard size={14} aria-hidden="true" />
                          <span>MiniMax H3（默认）</span>
                        </strong>
                        <small>支持文生视频、图生视频、首尾帧与九宫格视频。</small>
                      </div>
                      <span className={`ws-badge${status.minimaxVideoGeneration?.configured ? ' is-ok' : ''}`}>
                        {status.minimaxVideoGeneration?.configured ? '已配置' : '待连接'}
                      </span>
                    </div>
                    <div className="ws-field-row">
                      <label>MiniMax 密钥</label>
                      <input
                        className="ws-input"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={status.minimaxVideoGeneration?.configured ? '已配置，更新时再填写' : '输入 MiniMax H3 密钥'}
                        value={minimaxApiKey}
                        onChange={e => setMinimaxApiKey(e.target.value)}
                      />
                    </div>
                    <div className="ws-field-row">
                      <label>MiniMax 接口地址</label>
                      <input
                        className="ws-input"
                        type="url"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={status.minimaxVideoGeneration?.endpoint || '输入视频接口地址'}
                        value={minimaxBaseUrl}
                        onChange={e => setMinimaxBaseUrl(e.target.value)}
                      />
                    </div>

                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong className="ws-inline-title">
                          <Cpu size={14} aria-hidden="true" />
                          <span>Omni Flash 1.2</span>
                        </strong>
                        <small>视频生成备用引擎。</small>
                      </div>
                      <span className={`ws-badge${status.videoGeneration.configured ? ' is-ok' : ''}`}>
                        {status.videoGeneration.configured ? '已配置' : '待连接'}
                      </span>
                    </div>
                    <div className="ws-field-row">
                      <label>Omni 密钥</label>
                      <input
                        className="ws-input"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={status.videoGeneration.configured ? '已配置，更新时再填写' : '输入视频服务密钥'}
                        value={omniApiKey}
                        onChange={e => setOmniApiKey(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="ws-group">
                  <h3>参考素材私有存储</h3>
                  <div className="ws-card">
                    <div className="ws-row">
                      <div className="ws-row-copy">
                        <strong>私有存储桶</strong>
                        <small>Omni 通过私有存储桶临时链接读取参考素材；密钥仅保存在服务端内存。</small>
                      </div>
                      <span className={`ws-badge${status.keyframeStorage?.configured ? ' is-ok' : ''}`}>
                        {status.keyframeStorage?.configured ? '已配置' : '待连接'}
                      </span>
                    </div>
                    <div className="ws-field-row">
                      <label>项目地址</label>
                      <input
                        className="ws-input"
                        type="url"
                        autoComplete="off"
                        value={storageUrl || status.keyframeStorage?.url || ''}
                        placeholder="输入存储项目地址"
                        onChange={e => setStorageUrl(e.target.value)}
                      />
                    </div>
                    <div className="ws-field-row">
                      <label>服务端密钥</label>
                      <input
                        className="ws-input"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        value={storageKey}
                        placeholder={status.keyframeStorage?.configured ? '已配置，更新时再填写' : '输入服务端存储密钥'}
                        onChange={e => setStorageKey(e.target.value)}
                      />
                    </div>
                    <div className="ws-field-row">
                      <label>存储桶名称</label>
                      <input
                        className="ws-input"
                        autoComplete="off"
                        value={storageBucket || status.keyframeStorage?.bucket || 'sop-keyframes'}
                        onChange={e => setStorageBucket(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="ws-actions-bar">
                  <button
                    type="button"
                    className="ws-btn-primary"
                    disabled={busy || !canSaveModels}
                    onClick={() => onSaveModels({
                      imageApiKey,
                      imageBaseUrl,
                      imageModel,
                      minimaxApiKey,
                      minimaxBaseUrl,
                      omniApiKey,
                      storageUrl,
                      storageKey,
                      storageBucket,
                    })}
                  >
                    保存连接
                  </button>
                </div>
              </>
            )}

            {activeTab === 'invites' && <InviteAdminPanel />}
          </div>
        </section>
      </div>
    </dialog>
  );
}
