import { useState } from 'react';
import { FileText, LoaderCircle, Play, Table2 } from 'lucide-react';
import { referenceSceneTableTitle, type ReferenceSceneFrame, type ReferenceSceneTable } from '../../shared/agent-video-analysis';
import type { VideoCreativeDirection, VideoMasterPrompt, VideoProductionPlan } from '../../shared/video-production';
import { levelInfo } from '../../shared/replication-levels';
import { api } from '../api';
import { MediaPreviewDialog, type PreviewMedia } from '../MediaPreviewDialog';

const seconds = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 });

function SceneScreenshot({ frame, title }: { frame: ReferenceSceneFrame; title: string }) {
  const [failed, setFailed] = useState(false);
  const label = `${title} · ${seconds.format(frame.at)} 秒`;
  return <a className="iua-scene-frame" href={frame.url} target="_blank" rel="noreferrer" aria-label={`打开截图：${label}`} title={label}>
    {failed ? <span>截图加载失败</span> : <img src={frame.url} alt={label} loading="lazy" decoding="async" onError={() => setFailed(true)} />}
  </a>;
}

function PromptText({ label, text }: { label: string; text: string }) {
  const [status, setStatus] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setStatus('已复制'); }
    catch { setStatus('可选中文字后手动复制'); }
  };
  return <div className="iua-production-prompt">
    <div><strong>{label}</strong><button type="button" className="iua-answer-link" aria-label={`复制${label}`} onClick={() => void copy()}>复制</button><span role="status">{status}</span></div>
    <p>{text}</p>
  </div>;
}

function MasterPrompt({ master, label }: { master: VideoMasterPrompt; label: string }) {
  return <details className="iua-production-section">
    <summary>{label}</summary>
    <PromptText label="英文母版 Prompt" text={master.english} />
    <PromptText label="中文母版 Prompt" text={master.chinese} />
    <PromptText label="通用负面词" text={master.negativePrompt} />
    <PromptText label="参数建议" text={master.parameterNotes} />
  </details>;
}

export function ReferenceSceneTablePreview({ table, sourceTitle, projectId }: { table: ReferenceSceneTable; sourceTitle?: string; projectId?: string }) {
  const shotCount = table.rows.reduce((count, scene) => count + scene.shotCount, 0);
  const [clipUrls, setClipUrls] = useState<Record<number, string>>({});
  const [loadingIndex, setLoadingIndex] = useState<number | null>(null);
  const [clipError, setClipError] = useState('');
  const [preview, setPreview] = useState<{ media: PreviewMedia; hint: string } | null>(null);

  const playSceneClip = async (index: number) => {
    const scene = table.rows[index];
    if (!scene) return;
    setClipError('');
    const range = `${seconds.format(scene.start)}–${seconds.format(scene.end)} 秒`;
    const title = `场景 ${index + 1} · ${scene.title}`;
    const existingUrl = clipUrls[index] || scene.clipUrl;
    if (existingUrl) {
      setPreview({ media: { kind: 'video', url: existingUrl, title, poster: scene.frameUrl }, hint: range });
      return;
    }
    if (!projectId) {
      setClipError('当前上下文无法截取该场景视频片段。');
      return;
    }
    setLoadingIndex(index);
    try {
      const result = await api<{ clipUrl: string }>(`/api/projects/${projectId}/reference-scene-clips/${index}`, { method: 'POST' });
      setClipUrls(current => ({ ...current, [index]: result.clipUrl }));
      setPreview({ media: { kind: 'video', url: result.clipUrl, title, poster: scene.frameUrl }, hint: range });
    } catch (error) {
      setClipError(error instanceof Error ? error.message : '场景视频片段截取失败，请稍后重试。');
    } finally {
      setLoadingIndex(current => current === index ? null : current);
    }
  };

  return <article className="iua-artifact-preview" aria-label={referenceSceneTableTitle}>
    <header><div><Table2 size={18} aria-hidden="true" /><h2>{referenceSceneTableTitle}</h2></div></header>
    <p className="iua-artifact-meta">{table.rows.length} 个场景 · {shotCount} 个镜头 · {seconds.format(table.duration)} 秒{sourceTitle ? ` · ${sourceTitle}` : ''} · 点击时间可播放对应片段</p>
    {clipError && <p className="iua-error iua-artifact-meta" role="alert">{clipError}</p>}
    {table.masterPrompt && <MasterPrompt master={table.masterPrompt} label="原片 · 全片母版 Prompt" />}
    <div className="iua-scene-table-scroll" role="region" aria-label="场景与原片截图" tabIndex={0}>
      <table className="iua-scene-table" aria-label="参考视频场景表">
        <thead><tr>
          <th scope="col">#</th>
          <th scope="col">时间（秒）</th>
          <th scope="col">场景</th>
          <th scope="col">画面特征</th>
          <th scope="col">镜头数</th>
          <th scope="col">关键截图</th>
        </tr></thead>
        <tbody>{table.rows.map((scene, index) => {
          const rangeText = `${seconds.format(scene.start)}–${seconds.format(scene.end)}`;
          const loading = loadingIndex === index;
          const ready = Boolean(clipUrls[index] || scene.clipUrl);
          return <tr key={scene.start}>
            <td>{index + 1}</td>
            <td>
              <button
                type="button"
                className={`iua-scene-clip-btn${ready ? ' is-ready' : ''}`}
                disabled={loadingIndex !== null}
                aria-label={`播放场景 ${index + 1} 片段：${scene.title}（${rangeText} 秒）`}
                title={loading ? '正在截取片段…' : `点击播放该场景片段（${rangeText} 秒）`}
                onClick={() => void playSceneClip(index)}
              >
                {loading ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : <Play size={12} fill="currentColor" aria-hidden="true" />}
                <span>{rangeText}</span>
              </button>
            </td>
            <th scope="row">{scene.title}</th>
            <td>{scene.visual}
              {(scene.camera || scene.entities || scene.prompt) && <details className="iua-scene-details">
                <summary>场景镜卡</summary>
                {scene.camera && <p><strong>镜头语言</strong> {scene.camera}</p>}
                {scene.entities && <p><strong>实体</strong> {scene.entities}</p>}
                {scene.prompt && <PromptText label="单镜 Prompt" text={scene.prompt} />}
              </details>}
            </td>
            <td>{scene.shotCount}</td>
            <td><div className="iua-scene-frames">{(scene.keyframes || [{ at: scene.frameAt, url: scene.frameUrl }]).map(frame => <SceneScreenshot key={frame.url} frame={frame} title={scene.title} />)}</div></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {preview && <MediaPreviewDialog media={preview.media} hint={preview.hint} autoPlay onClose={() => setPreview(null)} />}
  </article>;
}

const methodLabels = { 'scene-clips': '逐场景图生视频', storyboard: '3×3 故事板', edit: '局部视频编辑' };
export const productionPlanTitle = '视频制作 · 调整方案';

export function VideoCreativeDirectionPreview({ direction }: { direction: VideoCreativeDirection }) {
  return <div className="video-creative-direction">
    <p>{direction.summary}</p>
    <dl>
      <div><dt>创意骨架 · 建议保留</dt><dd>{direction.preserve.length
        ? <ul>{direction.preserve.map((item, index) => <li key={index}>{item}</li>)}</ul>
        : '按本次方向重新设计。'}</dd></div>
      <div><dt>可调整元素 · 建议做法</dt><dd>{direction.changes.length
        ? <ul>{direction.changes.map((item, index) => <li key={index}>{item}</li>)}</ul>
        : '按当前方向沿用原片元素。'}</dd></div>
    </dl>
  </div>;
}

export function VideoProductionPlanPreview({ plan }: { plan: VideoProductionPlan }) {
  return <article className="iua-artifact-preview" aria-label={productionPlanTitle}>
    <header><div><FileText size={18} aria-hidden="true" /><h2>{productionPlanTitle}</h2></div></header>
    <p className="iua-artifact-meta">{methodLabels[plan.method]} · {plan.scenes.length} 个场景{plan.level ? ` · ${levelInfo(plan.level).label}` : ''}</p>
    {plan.creativeDirection ? <VideoCreativeDirectionPreview direction={plan.creativeDirection} /> : <>
      {plan.preserve && <p className="iua-artifact-meta">保留 {plan.preserve}</p>}
      {plan.change && <p className="iua-artifact-meta">调整 {plan.change}</p>}
    </>}
    {plan.originalMasterPrompt && <MasterPrompt master={plan.originalMasterPrompt} label="所选原片 · 母版 Prompt" />}
    <MasterPrompt master={plan.masterPrompt} label="调整后 · 全片母版 Prompt" />
    {plan.scenes.map((scene, index) => <details className="iua-production-section" key={scene.start}>
      <summary>{index + 1}. {scene.title} · {seconds.format(scene.start)}–{seconds.format(scene.end)} 秒</summary>
      {!!scene.originalFrames?.length && <div className="iua-production-frames">{scene.originalFrames.map(frame => <SceneScreenshot key={frame.id} frame={frame} title={scene.title} />)}</div>}
      {scene.visual && <p>{scene.visual}</p>}
      {scene.camera && <p><strong>镜头语言</strong> {scene.camera}</p>}
      {scene.entities && <p><strong>实体</strong> {scene.entities}</p>}
      {scene.originalPrompt && <PromptText label="原片单镜 Prompt" text={scene.originalPrompt} />}
      <PromptText label="场景视频 Prompt" text={scene.prompt} />
      {scene.keyframePrompt && <PromptText label="场景关键帧 Prompt" text={scene.keyframePrompt} />}
    </details>)}
  </article>;
}
