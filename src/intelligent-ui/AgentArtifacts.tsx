import { pageZoom } from '../pageZoom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CircleAlert, Code2, Crosshair, Download, ExternalLink, FileText, Film, Image as ImageIcon, LayoutDashboard, LoaderCircle, Pin, Table2, X } from 'lucide-react';
import type { AgentImage, GeneratedVideo, Project } from '../../shared/domain';
import { referenceSceneTableTitle, type ReferenceSceneTable } from '../../shared/agent-video-analysis';
import type { AgentMessage } from '../../shared/agent-message';
import type { IntelligentPanel } from '../../shared/intelligent-ui';
import type { ExperimentGraph } from '../../shared/experiment';
import type { OrcaAgentState } from '../../shared/orca';
import { agentPanelId, htmlPageTitle, parseAgentAnswer, type AgentAnswerPanel } from '../../shared/agent-answer';
import { a2uiPanelTitle } from '../../shared/a2ui';
import { intelligentUIConversationText } from './conversation';
import { VideoArtifactDetails } from './VideoArtifactDetails';
import { ImageArtifactDetails } from './GenerationArtifactDetails';
import { productionPlanTitle, ReferenceSceneTablePreview, VideoProductionPlanPreview } from './ReferenceSceneTable';
import type { VideoProductionPlan } from '../../shared/video-production';
import type { VideoDetailsLoader, VideoReferenceMedia } from './video-artifact';
import { supersededFailedSourceIds } from '../experiment-status';

export type AgentArtifact = {
  id: string; kind: 'image' | 'video' | 'text' | 'ui' | 'scene-table' | 'video-production'; title: string; createdAt: string;
  origin: 'input' | 'process' | 'output' | 'interface'; sourceId?: string; stepTitle?: string;
  sourceTitle?: string; sourceTime?: number; usedBy?: { id: string; title: string }[];
  url?: string; filename?: string; thumbnail?: string; source?: string;
  format?: AgentAnswerPanel['format']; complete?: boolean;
  status: 'running' | 'completed' | 'failed'; error?: string; warning?: string;
  width?: number; height?: number;
  generation?: GeneratedVideo; imageGeneration?: AgentImage; references?: VideoReferenceMedia[];
  sceneTable?: ReferenceSceneTable;
  productionPlan?: VideoProductionPlan;
};

export function collectAgentArtifacts(project: Project, messages: AgentMessage[], published?: IntelligentPanel, experiment?: ExperimentGraph, orca?: OrcaAgentState): AgentArtifact[] {
  const inputs = new Map<string, AgentArtifact>();
  const keyToCanonical = new Map<string, string>();
  const sourceIdToCanonical = new Map<string, string>();
  const canonicalSourceIds = new Map<string, Set<string>>();

  type InputCandidate = {
    sourceId: string;
    kind: 'image' | 'video';
    title: string;
    url?: string;
    filename?: string;
    mediaId?: string;
    thumbnail?: string;
    width?: number;
    height?: number;
    size?: number;
    createdAt: string;
  };

  const inputKeysFor = (item: InputCandidate) => {
    const keys: string[] = [];
    if (item.mediaId) keys.push(`${item.kind}:media:${item.mediaId}`);
    if (item.filename) keys.push(`${item.kind}:file:${item.filename}`);
    if (item.url) keys.push(`${item.kind}:url:${item.url}`);
    if (item.size && item.size > 0) keys.push(`${item.kind}:sig:${item.title}:${item.size}:${item.width ?? ''}:${item.height ?? ''}`);
    return keys;
  };

  const registerInput = (item: InputCandidate) => {
    const existingById = sourceIdToCanonical.get(item.sourceId);
    const keys = inputKeysFor(item);
    const canonicalId = existingById || keys.map(key => keyToCanonical.get(key)).find((id): id is string => !!id) || item.sourceId;
    const existing = inputs.get(canonicalId);
    if (existing) {
      if (!existing.thumbnail && item.thumbnail) existing.thumbnail = item.thumbnail;
      if (!existing.width && item.width) existing.width = item.width;
      if (!existing.height && item.height) existing.height = item.height;
      if (!existing.filename && item.filename) existing.filename = item.filename;
      if (!existing.url && item.url) existing.url = item.url;
    } else {
      inputs.set(canonicalId, {
        id: `input:${canonicalId}`,
        sourceId: canonicalId,
        kind: item.kind,
        origin: 'input',
        title: item.title,
        url: item.url,
        filename: item.filename,
        thumbnail: item.thumbnail,
        width: item.width,
        height: item.height,
        createdAt: item.createdAt,
        status: 'completed',
      });
    }
    sourceIdToCanonical.set(item.sourceId, canonicalId);
    let aliases = canonicalSourceIds.get(canonicalId);
    if (!aliases) {
      aliases = new Set();
      canonicalSourceIds.set(canonicalId, aliases);
    }
    aliases.add(item.sourceId);
    aliases.add(canonicalId);
    for (const key of keys) keyToCanonical.set(key, canonicalId);
  };

  for (const message of messages) {
    for (const image of message.images || []) {
      registerInput({ sourceId: image.id, kind: 'image', title: image.name, url: image.url, filename: image.filename, createdAt: message.createdAt });
    }
    for (const video of message.videos || []) {
      registerInput({ sourceId: video.id, kind: 'video', title: video.name, url: video.url, filename: video.filename, thumbnail: video.thumbnail, createdAt: message.createdAt });
    }
  }
  for (const asset of project.assets) {
    registerInput({
      sourceId: asset.id,
      kind: asset.kind === 'product' ? 'image' : 'video',
      title: asset.name,
      url: asset.url,
      filename: asset.filename,
      mediaId: asset.mediaId,
      thumbnail: asset.thumbnail,
      width: asset.width,
      height: asset.height,
      size: asset.size,
      createdAt: project.createdAt,
    });
  }
  const opaqueNamePattern = /^(?:agent-image|minimax|video|image|frame|grid|storyboard|output|artifact|composed)[-_][0-9a-f-]{8,}(?:\.[a-z0-9]+)?$/i;
  const uuidOnlyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\.[a-z0-9]+)?$/i;
  const isOpaqueName = (value?: string) => {
    const trimmed = value?.trim();
    if (!trimmed) return true;
    return opaqueNamePattern.test(trimmed) || uuidOnlyPattern.test(trimmed);
  };
  const semanticNodeInfo = (sourceId?: string): { title?: string; stepTitle?: string } => {
    if (!sourceId || !experiment?.nodes?.length) return {};
    const node = experiment.nodes.find(n => n.sourceId === sourceId && n.kind === 'artifact')
      || experiment.nodes.find(n => n.sourceId === sourceId);
    if (!node) return {};
    const step = node.kind === 'step'
      ? node
      : experiment.nodes.find(s => s.kind === 'step' && node.inputs.includes(s.id));
    const cleanNodeTitle = node.title?.replace(/\s*·\s*产物(?:\s*\d+)?$/, '').trim();
    const title = (!isOpaqueName(cleanNodeTitle) && cleanNodeTitle) || (!isOpaqueName(step?.title) && step?.title) || undefined;
    return { title, stepTitle: step?.title };
  };
  const suppressedFailedIds = supersededFailedSourceIds(experiment);
  const artifacts: AgentArtifact[] = [
    ...inputs.values(),
    ...(experiment?.files || []).map(file => {
      const node = experiment?.nodes.find(node => node.sourceId === file.id && node.kind === 'artifact');
      const step = experiment?.nodes.find(step => step.kind === 'step' && node?.inputs.includes(step.id));
      const canonicalRefId = file.sourceId ? (sourceIdToCanonical.get(file.sourceId) || file.sourceId) : undefined;
      const sourceTitle = file.sourceId ? project.assets.find(asset => asset.id === file.sourceId)?.name || experiment?.files?.find(source => source.id === file.sourceId)?.title || (canonicalRefId ? inputs.get(canonicalRefId)?.title : undefined) : undefined;
      return { ...file, id: `file:${file.id}`, sourceId: file.id, kind: file.mediaType, origin: file.purpose === 'output' ? 'output' as const : 'process' as const, createdAt: file.createdAt || messages.find(message => message.text.includes(file.url))?.createdAt || project.createdAt, stepTitle: step?.title, sourceTitle };
    }),
    ...(project.agentImages || []).filter(image => !(image.status === 'failed' && suppressedFailedIds.has(image.id))).map(image => {
      const info = semanticNodeInfo(image.id);
      const fallback = (!isOpaqueName(image.filename) && image.filename) || image.prompt || '生成图片';
      return { ...image, imageGeneration: image, id: `image:${image.id}`, sourceId: image.id, origin: 'output' as const, kind: 'image' as const, title: info.title || fallback, stepTitle: info.stepTitle };
    }),
    ...project.generatedVideos.filter(video => !(video.status === 'failed' && suppressedFailedIds.has(video.id))).map(video => {
      const info = semanticNodeInfo(video.id);
      const fallback = (!isOpaqueName(video.filename) && video.filename) || video.prompt || '生成视频';
      return { ...video, generation: video, id: `video:${video.id}`, sourceId: video.id, origin: 'output' as const, kind: 'video' as const, title: info.title || fallback, stepTitle: info.stepTitle, createdAt: video.startedAt };
    }),
    ...(project.composedVideos || []).map(video => {
      const info = semanticNodeInfo(video.id);
      const fallback = (!isOpaqueName(video.filename) && video.filename) || '合成视频';
      return { ...video, id: `composed:${video.id}`, sourceId: video.id, origin: 'output' as const, kind: 'video' as const, title: info.title || fallback, stepTitle: info.stepTitle, createdAt: video.startedAt, status: 'completed' as const };
    }),
    ...(project.productionStoryboards || []).map(grid => ({ ...grid, id: `storyboard:${grid.id}`, sourceId: grid.id, origin: 'process' as const, kind: 'image' as const, title: `制作故事板 · ${grid.start}–${grid.end} 秒`, createdAt: grid.generatedAt, status: 'completed' as const })),
  ];
  const sceneTable = project.referenceSceneTable;
  const referenceVideo = sceneTable && project.assets.find(asset => asset.kind === 'video' && asset.id === sceneTable.videoId);
  if (sceneTable && referenceVideo) artifacts.push({
    id: `scene-table:${referenceVideo.id}`, kind: 'scene-table', origin: 'output', status: 'completed',
    title: referenceSceneTableTitle, createdAt: sceneTable.createdAt, sourceTitle: referenceVideo.name,
    thumbnail: sceneTable.rows[0]?.frameUrl, sceneTable,
  });
  if (project.videoProductionPlan) artifacts.push({ id: `production-plan:${project.id}`, kind: 'video-production', title: productionPlanTitle,
    createdAt: project.videoProductionPlan.updatedAt, productionPlan: project.videoProductionPlan, origin: 'output', status: 'completed' });
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    parseAgentAnswer(message.text, message.presentation, message.uiEngine).panels.forEach((panel, index) => {
      const title = panel.format === 'html' ? htmlPageTitle(panel.source)
        : panel.format === 'a2ui' ? (panel.complete ? a2uiPanelTitle(panel.source) : '正在生成交互界面…')
        : intelligentUIConversationText(panel.source).split('\n').find(line => line.trim())?.replace(/^\*\*|\*\*$/g, '') || '交互界面';
      artifacts.push({ id: agentPanelId(message.id, index), kind: 'ui', origin: 'interface', title, ...panel, createdAt: message.createdAt, status: panel.complete ? 'completed' : 'running' });
    });
  }
  if (published && !artifacts.some(artifact => artifact.source === published.source && artifact.format === (published.format ?? 'openui'))) {
    artifacts.push({ id: `ui:${published.id}`, kind: 'ui', origin: 'interface', title: published.title, source: published.source, format: published.format ?? 'openui', createdAt: published.createdAt, status: 'completed' });
  }
  for (const run of orca?.codingRuns || []) {
    const htmlSource = run.html?.trim()
      || run.files?.find(file => file.path === run.entryPath || file.language === 'html' || /\.html?$/i.test(file.path))?.content?.trim()
      || '';
    if (run.status === 'failed' && !htmlSource) continue;
    if (htmlSource && artifacts.some(artifact => artifact.kind === 'ui' && artifact.source?.trim() === htmlSource)) continue;
    artifacts.push({
      id: `orca:${run.id}`,
      sourceId: run.id,
      kind: 'ui',
      format: 'html',
      origin: 'output',
      title: run.title || (htmlSource ? htmlPageTitle(htmlSource) : 'HTML 页面'),
      stepTitle: run.adopted ? 'Code Lab · 已采纳' : 'Code Lab · HTML',
      source: htmlSource || undefined,
      complete: run.status === 'completed' && Boolean(htmlSource),
      status: run.status,
      error: run.error,
      createdAt: run.updatedAt || run.createdAt,
    });
  }
  for (const video of project.generatedVideos) for (const reference of video.referenceMedia || []) {
    const kind = reference.role === 'reference_video' ? 'video' : 'image';
    const canonicalRefId = sourceIdToCanonical.get(reference.id) || reference.id;
    const nodeInfo = semanticNodeInfo(canonicalRefId);
    const resolvedTitle = nodeInfo.title || (!isOpaqueName(reference.name) ? reference.name : undefined) || (kind === 'video' ? '参考视频' : '参考图片');
    if (!artifacts.some(artifact => artifact.sourceId === canonicalRefId && artifact.kind === kind)) artifacts.push({
      id: `reference:${reference.id}`, sourceId: reference.id, kind, origin: 'process', title: resolvedTitle,
      filename: reference.filename, url: reference.url, createdAt: video.startedAt, status: 'completed',
    });
  }
  for (const artifact of artifacts) {
    const matchIds = (artifact.sourceId && canonicalSourceIds.get(artifact.sourceId)) || (artifact.sourceId ? new Set([artifact.sourceId]) : null);
    artifact.usedBy = [
      ...project.generatedVideos.filter(video => matchIds && video.referenceIds?.some(rid => matchIds.has(rid)) && (video.requestId || video.status === 'completed'))
        .map(video => ({ id: `video:${video.id}`, title: semanticNodeInfo(video.id).title || video.prompt.slice(0, 80) || '生成视频' })),
      ...(project.agentImages || []).filter(image => matchIds && image.referenceIds?.some(rid => matchIds.has(rid)) && image.status === 'completed')
        .map(image => ({ id: `image:${image.id}`, title: semanticNodeInfo(image.id).title || image.prompt.slice(0, 80) || '生成图片' })),
    ];
  }
  for (const artifact of artifacts) if (artifact.generation || artifact.imageGeneration) {
    const video = artifact.generation;
    const ids = artifact.imageGeneration?.referenceIds || video?.referenceIds || (video?.storyboardGridId ? [video.storyboardGridId] : []);
    artifact.references = ids.map((id, index) => {
      const snapshot = video?.referenceMedia?.find(reference => reference.id === id);
      const canonicalId = sourceIdToCanonical.get(id) || id;
      const source = artifacts.find(item => item.sourceId === canonicalId && item.kind === (snapshot?.role === 'reference_video' ? 'video' : 'image'));
      const grid = [...project.storyboardGrids || [], ...project.productionStoryboards || []].find(grid => grid.id === id);
      const nodeInfo = semanticNodeInfo(canonicalId);
      const resolvedTitle = nodeInfo.title
        || (source && !isOpaqueName(source.title) ? source.title : undefined)
        || (snapshot && !isOpaqueName(snapshot.name) ? snapshot.name : undefined)
        || (grid ? `分镜网格 · ${grid.start}–${grid.end} 秒` : undefined)
        || (snapshot?.role === 'reference_video' ? '参考视频' : '参考图片');
      return { id, artifactId: source?.id, title: resolvedTitle, filename: snapshot?.filename || source?.filename || grid?.filename, url: snapshot?.url || source?.url || grid?.url,
        role: snapshot?.role || video?.minimax?.request?.inputs[index]?.role || (video?.providerRequest?.first_last_frame ? index === 0 ? 'first_frame' : 'last_frame' : 'reference_image') };
    });
  }
  return artifacts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const originLabels = { input: '原始素材', process: '过程素材', output: '生成结果', interface: '界面' };
const kindLabels = { image: '图片', video: '视频', text: '其它', ui: '界面', 'scene-table': '场景表', 'video-production': '制作方案' };

function formatArtifactTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
    return time;
  }
  const md = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return date.getFullYear() === now.getFullYear() ? `${md} ${time}` : `${date.getFullYear()}-${md} ${time}`;
}

function ArtifactThumbnail({ artifact }: { artifact: AgentArtifact }) {
  const [failed, setFailed] = useState(false);
  const src = artifact.kind === 'image' ? artifact.url : artifact.thumbnail;
  return src && !failed ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} /> : <AgentArtifactIcon kind={artifact.kind} format={artifact.format} />;
}

function ArtifactContextMenu({ menu, canLocate, onOpen, onLocate, onClose }: {
  menu: { artifact: AgentArtifact; x: number; y: number };
  canLocate: boolean;
  onOpen: (artifact: AgentArtifact, pin?: boolean) => void;
  onLocate?: (artifact: AgentArtifact) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onScroll = () => onClose();
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);
  const zoom = pageZoom();
  const left = Math.min(menu.x / zoom, Math.max(8, window.innerWidth / zoom - 220));
  const top = Math.min(menu.y / zoom, Math.max(8, window.innerHeight / zoom - 150));
  return <div ref={ref} className="iua-artifact-context-menu" role="menu" aria-label="产物操作" style={{ left, top }}>
    {onLocate && <button type="button" role="menuitem" disabled={!canLocate} title={canLocate ? '在创作实验台执行画布中定位并高亮对应节点' : '该素材未关联到当前执行画布节点'} onClick={() => { onLocate(menu.artifact); onClose(); }}><Crosshair size={14} aria-hidden="true" /><span>打开对应画布位置</span></button>}
    <button type="button" role="menuitem" onClick={() => { onOpen(menu.artifact, true); onClose(); }}><Pin size={14} aria-hidden="true" /><span>在新标签页固定打开</span></button>
    {menu.artifact.url && <a role="menuitem" href={menu.artifact.url} download={menu.artifact.filename || 'artifact'} onClick={onClose}><Download size={14} aria-hidden="true" /><span>下载原文件</span></a>}
  </div>;
}

export function AgentTaskAssets({ artifacts, active = true, onOpen, onClose, onLocateInCanvas, canLocateInCanvas }: {
  artifacts: AgentArtifact[]; active?: boolean; onOpen: (artifact: AgentArtifact, pin?: boolean) => void; onClose?: () => void;
  onLocateInCanvas?: (artifact: AgentArtifact) => void; canLocateInCanvas?: (artifact: AgentArtifact) => boolean;
}) {
  const [filter, setFilter] = useState('all');
  const [kind, setKind] = useState('all');
  const [lastOpenedId, setLastOpenedId] = useState<string>();
  const [contextMenu, setContextMenu] = useState<{ artifact: AgentArtifact; x: number; y: number } | null>(null);
  const list = useRef<HTMLElement>(null);
  const scrollPosition = useRef(0);
  useLayoutEffect(() => {
    if (active && list.current) list.current.scrollTop = scrollPosition.current;
  }, [active]);
  const media = artifacts.filter(artifact => artifact.kind !== 'ui' || artifact.format === 'html');
  const kinds = [{ id: 'all', label: '全部', icon: LayoutDashboard }, { id: 'video', label: '视频', icon: Film }, { id: 'image', label: '图片', icon: ImageIcon }, { id: 'other', label: '其它', icon: FileText }];
  const filters = [{ id: 'all', label: '不限' }, { id: 'process', label: '过程素材' }, { id: 'used', label: '已用于生成' }, { id: 'input', label: '原始素材' }, { id: 'output', label: '生成结果' }];
  const matchesKind = (artifact: AgentArtifact, value: string) => value === 'all' || (value === 'other' ? artifact.kind !== 'image' && artifact.kind !== 'video' : artifact.kind === value);
  const matches = (artifact: AgentArtifact, value: string) => value === 'all' || (value === 'used' ? !!artifact.usedBy?.length : artifact.origin === value);
  const kindMedia = media.filter(artifact => matchesKind(artifact, kind));
  const visible = kindMedia.filter(artifact => matches(artifact, filter));
  return <section className="iua-task-assets" aria-label="当前任务素材" ref={list} onScroll={event => { if (active) scrollPosition.current = event.currentTarget.scrollTop; }}>
    <header><div><h2>当前任务素材 <span>{media.length}</span></h2><p>过程素材仅保存在本机，不会自动加入素材库或同步云端。</p></div>{onClose && <button type="button" className="iua-icon-button" aria-label="关闭任务素材" title="关闭任务素材" onClick={onClose}><X size={18} /></button>}</header>
    <div className="iua-asset-filters iua-asset-kind-filters" role="group" aria-label="素材类型">{kinds.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={kind === id} onClick={() => { setKind(id); setFilter('all'); }}><Icon size={15} aria-hidden="true" />{label}<span>{media.filter(artifact => matchesKind(artifact, id)).length}</span></button>)}</div>
    <div className="iua-asset-source-filters"><span>来源与用途</span><div className="iua-asset-filters" role="group" aria-label="筛选任务素材">{filters.map(item => <button type="button" key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}<span>{kindMedia.filter(artifact => matches(artifact, item.id)).length}</span></button>)}</div></div>
    {visible.length ? <ul className="iua-asset-grid">{visible.map(artifact => { const timeLabel = formatArtifactTime(artifact.createdAt); return <li key={artifact.id}><button type="button" aria-current={lastOpenedId === artifact.id ? 'true' : undefined} onClick={() => { setLastOpenedId(artifact.id); onOpen(artifact); }} onDoubleClick={() => { setLastOpenedId(artifact.id); onOpen(artifact, true); }} onContextMenu={event => { event.preventDefault(); setContextMenu({ artifact, x: event.clientX, y: event.clientY }); }} title={artifact.title}>
      <span className="iua-asset-cover"><ArtifactThumbnail artifact={artifact} /><span className="iua-asset-kind"><AgentArtifactIcon kind={artifact.kind} format={artifact.format} />{artifact.kind === 'ui' && artifact.format === 'html' ? 'HTML' : kindLabels[artifact.kind]}</span>{artifact.status === 'running' && <LoaderCircle className="spin" size={20} />}{artifact.status === 'failed' && <CircleAlert size={20} />}</span>
      <strong>{artifact.title}</strong><span className="iua-asset-description">{originLabels[artifact.origin]}{artifact.sourceTime !== undefined ? ` · ${artifact.sourceTime} 秒` : ''}{artifact.usedBy?.length ? ' · 已用于生成' : ''}{timeLabel ? ` · ${timeLabel}` : ''}</span>
      {artifact.stepTitle && artifact.stepTitle !== artifact.title && <span className="iua-asset-description">{artifact.stepTitle}</span>}
    </button></li>; })}</ul> : <div className="iua-artifacts-empty"><ImageIcon size={28} /><p>{media.length ? '这里暂时没有素材' : '还没有任务素材'}</p><span>{media.length ? '可以切换上方筛选查看其他素材。' : '上传素材或开始任务后，Agent 保存的抽帧、截图和产物会显示在这里。'}</span></div>}
    {contextMenu && <ArtifactContextMenu menu={contextMenu} canLocate={canLocateInCanvas ? canLocateInCanvas(contextMenu.artifact) : !!contextMenu.artifact.sourceId} onOpen={onOpen} onLocate={onLocateInCanvas} onClose={() => setContextMenu(null)} />}
  </section>;
}

export function AgentArtifactIcon({ kind, format, size = 18 }: { kind: AgentArtifact['kind']; format?: AgentArtifact['format']; size?: number }) {
  const Icon = kind === 'image' ? ImageIcon : kind === 'video' ? Film : kind === 'scene-table' ? Table2 : kind === 'ui' && format === 'html' ? Code2 : FileText;
  return <Icon size={size} aria-hidden="true" />;
}

export function AgentArtifacts({ artifacts, activeId, onOpen, onClose, onLocateInCanvas, canLocateInCanvas }: {
  artifacts: AgentArtifact[]; activeId: string; onOpen: (artifact: AgentArtifact, pin?: boolean) => void; onClose: () => void;
  onLocateInCanvas?: (artifact: AgentArtifact) => void; canLocateInCanvas?: (artifact: AgentArtifact) => boolean;
}) {
  const [contextMenu, setContextMenu] = useState<{ artifact: AgentArtifact; x: number; y: number } | null>(null);
  return <aside className="iua-artifacts" id="iua-artifact-summary" aria-label="素材与产物">
    <header><h2>素材与产物 <span>{artifacts.length}</span></h2><button type="button" className="iua-icon-button" aria-label="收起产物" onClick={onClose}><X size={16} /></button></header>
    {artifacts.length ? <ul className="iua-artifact-list">{artifacts.map(artifact => { const timeLabel = formatArtifactTime(artifact.createdAt); const metaLabel = artifact.format === 'html' && artifact.stepTitle ? artifact.stepTitle : originLabels[artifact.origin]; return <li key={artifact.id}>
      <button type="button" className="iua-artifact-item" aria-current={activeId === artifact.id ? 'true' : undefined} onClick={() => onOpen(artifact)} onDoubleClick={() => onOpen(artifact, true)} onContextMenu={event => { event.preventDefault(); setContextMenu({ artifact, x: event.clientX, y: event.clientY }); }} title={timeLabel ? `${artifact.title} (${timeLabel})` : artifact.title}>
        <span className="iua-artifact-thumbnail"><ArtifactThumbnail artifact={artifact} /></span>
        <span className="iua-artifact-description"><strong>{artifact.title}</strong><span className="iua-artifact-meta-row"><span>{metaLabel}{artifact.status === 'running' ? ' · 生成中' : artifact.status === 'failed' ? ' · 生成失败' : ''}</span>{timeLabel && <time dateTime={artifact.createdAt}>{timeLabel}</time>}</span></span>
        {artifact.status === 'running' ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : artifact.status === 'failed' ? <CircleAlert size={14} aria-hidden="true" /> : null}
      </button>
    </li>; })}</ul> : <div className="iua-artifacts-empty"><ImageIcon size={25} aria-hidden="true" /><p>还没有素材与产物</p><span>上传的素材、过程图片和生成结果会收纳在这里。</span></div>}
    {contextMenu && <ArtifactContextMenu menu={contextMenu} canLocate={canLocateInCanvas ? canLocateInCanvas(contextMenu.artifact) : !!contextMenu.artifact.sourceId} onOpen={onOpen} onLocate={onLocateInCanvas} onClose={() => setContextMenu(null)} />}
  </aside>;
}

function ArtifactText({ url }: { url: string }) {
  const [result, setResult] = useState<{ url: string; text?: string; error?: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { signal: controller.signal, credentials: 'same-origin' }).then(async response => {
      if (!response.ok) throw new Error('文件暂时无法读取，请尝试下载原文件。');
      const text = await response.text();
      if (!controller.signal.aborted) setResult({ url, text });
    }).catch(failure => { if (!controller.signal.aborted) setResult({ url, error: failure.message }); });
    return () => controller.abort();
  }, [url]);
  return result?.url === url ? result.error ? <p role="alert">{result.error}</p> : <pre className="iua-artifact-text">{result.text}</pre> : <p role="status">正在读取文件…</p>;
}

export function AgentArtifactPreview({ artifact, projectId, onOpen, onLoadVideo, onRecreate, disabled }: { artifact: AgentArtifact; projectId?: string; onOpen?: (artifactId: string) => void; onLoadVideo?: VideoDetailsLoader; onRecreate?: (video: GeneratedVideo) => void; disabled?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (artifact.generation) return <VideoArtifactDetails artifact={{ ...artifact, generation: artifact.generation }} onOpen={onOpen} onLoad={onLoadVideo} onRecreate={onRecreate} disabled={disabled} />;
  if (artifact.imageGeneration) return <ImageArtifactDetails artifact={{ ...artifact, imageGeneration: artifact.imageGeneration }} onOpen={onOpen} />;
  if (artifact.sceneTable) return <ReferenceSceneTablePreview table={artifact.sceneTable} sourceTitle={artifact.sourceTitle} projectId={projectId} />;
  if (artifact.productionPlan) return <VideoProductionPlanPreview plan={artifact.productionPlan} />;
  return <article className="iua-artifact-preview" aria-label={artifact.title}>
    <header><div><AgentArtifactIcon kind={artifact.kind} format={artifact.format} /><h2>{artifact.title}</h2></div>{artifact.url && <a href={artifact.url} download={artifact.filename || 'artifact'}><Download size={15} aria-hidden="true" />下载</a>}</header>
    <p className="iua-artifact-meta">{originLabels[artifact.origin]}{artifact.stepTitle ? ` · ${artifact.stepTitle}` : ''}{artifact.sourceTitle ? ` · 来源：${artifact.sourceTitle}` : ''}{artifact.sourceTime !== undefined ? ` · ${artifact.sourceTime} 秒` : ''}</p>
    <div className="iua-artifact-stage">{artifact.url ? failed ? <div className="iua-artifacts-empty" role="alert"><ImageIcon size={28} /><p>素材暂时无法加载</p><button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>重试</button><a href={artifact.url} target="_blank" rel="noreferrer"><ExternalLink size={14} />打开原文件</a></div>
      : artifact.kind === 'image' ? <img key={attempt} src={artifact.url} alt={artifact.title} onError={() => setFailed(true)} />
      : artifact.kind === 'text' ? <ArtifactText url={artifact.url} />
      : <video src={artifact.url} poster={artifact.thumbnail} controls playsInline preload="metadata" aria-label={artifact.title} onError={() => setFailed(true)} />
      : <p role="status">{artifact.error || (artifact.status === 'running' ? '正在生成，完成后会显示在这里。' : '这份产物暂时无法预览。')}</p>}</div>
    {!!artifact.usedBy?.length && <div className="iua-artifact-usage"><span>已用于生成</span>{artifact.usedBy.map(video => <button key={video.id} type="button" onClick={() => onOpen?.(video.id)}>{video.title}</button>)}</div>}
    {artifact.width && artifact.height && <p className="iua-artifact-meta">{artifact.width} × {artifact.height}</p>}
    {artifact.warning && <p className="iua-artifact-meta" role="status">{artifact.warning}</p>}
  </article>;
}
