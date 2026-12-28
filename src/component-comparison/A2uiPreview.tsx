import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { A2uiSurfaces } from '../intelligent-ui/A2uiPanel';
import { createA2uiDemo } from './a2ui-demo';
import { SchemeHeader } from './SchemeHeader';
import { a2uiUnavailableReason, type A2uiExample } from './a2ui-examples';
import type { ComparisonStyle } from './preferences';

type Demo = Awaited<ReturnType<typeof createA2uiDemo>>;

export default function A2uiPreview({ example, theme, mode, onShowBill }: {
  example: A2uiExample;
  theme: ComparisonStyle;
  mode: 'page' | 'atomic' | 'code';
  onShowBill?: () => void;
}) {
  const [demo, setDemo] = useState<Demo>();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const reason = a2uiUnavailableReason(example.id);

  useEffect(() => {
    if (reason) return;
    let disposed = false;
    let mounted: Demo | undefined;
    void createA2uiDemo(example, message => { if (!disposed) setFeedback(message); }).then(result => {
      if (disposed) result.dispose();
      else {
        mounted = result;
        setDemo(result);
      }
    }).catch(() => { if (!disposed) setError('无法加载此 A2UI 示例。'); });
    return () => {
      disposed = true;
      mounted?.dispose();
    };
  }, [example.id, example.code, example.native, reason]);

  async function copySource() {
    if (!demo) return;
    try {
      await navigator.clipboard.writeText(demo.source);
      setFeedback('已复制 A2UI JSON。');
    } catch {
      setFeedback('复制失败，请手动选择下方源码。');
    }
  }

  const atomic = mode === 'atomic';
  const title = mode === 'code' ? 'Google A2UI · JSON' : 'Google A2UI';
  const components = atomic && demo ? [...new Set([...demo.processor.getSurfaces().values()].flatMap(
    surface => [...surface.componentsModel.values].map(component => component.type),
  ))] : [];

  return (
    <section className={atomic ? 'lab-compare-preview' : 'studio-canvas-card'} aria-label={title}>
      {mode === 'code' ? (
        <div className="studio-canvas-bar">
          <strong>{title}</strong>
          {demo && (
            <button type="button" className="studio-action-btn" onClick={copySource}>
              <Copy size={13} aria-hidden />复制 JSON
            </button>
          )}
        </div>
      ) : <SchemeHeader id="a2ui" />}
      {reason || error ? (
        <div className="studio-preview-note">
          <p role={error ? 'alert' : 'status'}>{reason || error}</p>
          {reason && onShowBill && <button className="studio-action-btn" type="button" onClick={onShowBill}>查看分账示例</button>}
        </div>
      ) : !demo ? <p className="studio-preview-note" role="status">正在加载 A2UI…</p> : (
        <>
          {demo.notes.length > 0 && <div className="studio-preview-note">{demo.notes.join(' · ')}</div>}
          {mode === 'code' ? (
            <pre className="studio-code-pre">{demo.source}</pre>
          ) : (
            <div className="studio-canvas-body intelligent-ui-surface studio-a2ui" data-no-i18n data-theme={theme === 'original' ? 'light' : theme}>
              <A2uiSurfaces processor={demo.processor} />
            </div>
          )}
          {feedback && <div role="status" className="studio-demo-feedback">{feedback}</div>}
          {atomic && (
            <footer className="lab-compare-preview-footer">
              <div className="lab-compare-components">{components.map(name => <code key={name}>{name}</code>)}</div>
              <details><summary>查看示例源码</summary><pre>{demo.source}</pre></details>
            </footer>
          )}
        </>
      )}
    </section>
  );
}
