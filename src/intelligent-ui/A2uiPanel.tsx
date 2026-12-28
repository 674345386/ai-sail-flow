import { useEffect, useEffectEvent, useState } from 'react';
import { A2uiSurface, MarkdownContext } from '@a2ui/react';
import { renderMarkdown } from '@a2ui/markdown-it';
import type { ActionPayload } from '@a2ui/web_core';
import type { ActionMessage } from '@a2ui/web_core/v1_0';
import { createA2uiProcessor } from '../../shared/a2ui-processor';
import './a2ui-panel.css';

type Processor = ReturnType<typeof createA2uiProcessor>;

export default function A2uiPanel({ source, complete, streaming, disabled, onSubmit }: {
  source: string;
  complete: boolean;
  streaming: boolean;
  disabled: boolean;
  onSubmit: (message: ActionMessage) => void;
}) {
  const [processor, setProcessor] = useState<Processor | null>();
  const submit = useEffectEvent(({ name, context, userMessage, surfaceId, sourceComponentId, timestamp }: ActionPayload) => {
    if (disabled || streaming || !complete) return;
    onSubmit({ version: '1.0', action: { name, context, userMessage, surfaceId, sourceComponentId, timestamp } });
  });

  // While the fence is open, only process committed JSONL lines. Reuse the
  // processor across unrelated SSE events so edits in form fields survive.
  const committed = complete ? source : source.slice(0, Math.max(0, source.lastIndexOf('\n')));
  useEffect(() => {
    if (!committed) {
      setProcessor(null);
      return;
    }
    try {
      const next = createA2uiProcessor(committed, action => submit(action));
      setProcessor(next);
      return () => next.dispose();
    } catch {
      setProcessor(null);
    }
  }, [committed]);

  if ((!complete && !streaming) || (complete && processor === null)) {
    return <p className="iua-message-note" role="alert">交互界面未能完整生成，请让 Agent 重新生成。</p>;
  }
  if (!processor) return <p className="iua-message-note" role="status">正在生成交互界面…</p>;
  return <A2uiSurfaces processor={processor} disabled={disabled || !complete} streaming={streaming} />;
}

export function A2uiSurfaces({ processor, disabled = false, streaming = false }: {
  processor: Processor;
  disabled?: boolean;
  streaming?: boolean;
}) {
  return (
    <div className="iua-a2ui" data-no-i18n inert={disabled || streaming} aria-busy={streaming}>
      <MarkdownContext.Provider value={renderMarkdown}>
        {[...processor.getSurfaces().values()].map(surface => (
          <A2uiSurface key={surface.id} surface={surface} />
        ))}
      </MarkdownContext.Provider>
    </div>
  );
}
