import { lazy, Suspense, useEffect, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';
import { getMediaConnection, useDecorativeMedia } from './useDecorativeMedia';

const ShaderScene = lazy(() => import('./ShaderScene'));
const BorderScene = lazy(() => import('./ShaderScene').then(module => ({ default: module.BorderScene })));
export type ShaderVariant = 'hero' | 'heading' | 'automatic' | 'manual' | 'canvas';
export type BorderVariant = 'start' | 'masthead' | 'prompt' | 'workspace';
let webGLAvailable: boolean | undefined;

function supportsWebGL() {
  if (webGLAvailable !== undefined) return webGLAvailable;
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    webGLAvailable = !!context;
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webGLAvailable = false;
  }
  return webGLAvailable;
}

function useShaderReady(enabled: boolean) {
  const reduced = useReducedMotion();
  const animated = enabled && !reduced;
  const [supported, setSupported] = useState(false);
  useEffect(() => { if (animated) setSupported(supportsWebGL()); }, [animated]);
  return animated && supported;
}

export function ShaderBorder({ variant }: { variant: BorderVariant }) {
  // Controls appear with the UI, independent of window.load and network estimates.
  const ready = useShaderReady(!getMediaConnection()?.saveData);
  const fallback = <div aria-hidden="true" className={`sail-pulse sail-pulse-${variant}`} />;
  return ready ? <Suspense fallback={fallback}><BorderScene variant={variant} /></Suspense> : fallback;
}

/** Decoration stays out of document flow and never intercepts workspace input. */
export default function ShaderBackdrop({ variant }: { variant: ShaderVariant }) {
  const decorativeReady = useDecorativeMedia();
  const ready = useShaderReady(decorativeReady && variant !== 'heading' && variant !== 'canvas');
  return <span className={`sail-shader-background sail-shader-${variant}`} aria-hidden="true">
    {ready && <Suspense fallback={null}><ShaderScene variant={variant} /></Suspense>}
    <span className="sail-shader-veil" />
  </span>;
}
