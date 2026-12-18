import { GrainGradient, MeshGradient, PulsingBorder, SmokeRing } from '@paper-design/shaders-react';
import { useCallback, useState, type CSSProperties } from 'react';
import type { BorderVariant, ShaderVariant } from './ShaderBackdrop';

const mist = ['#ffffff', '#e9f0f7', '#d5e8ee', '#f8fafc'];
const mint = ['#bed0ba', '#dce7cf', '#a6cfda'];
const lavender = ['#c8ccdf', '#e3d9df', '#b5cbd8'];
const smoke = ['#c8c8d0'];

// Remocn's shader-pulsing-border uses Paper's PulsingBorder. Use the live
// animation clock and transparent backing so the existing surfaces show through.
const borders = {
  start: {
    speed: 1.25, frame: 1600, halo: 10, radius: 6, stroke: 1.4, intensity: .23,
    softness: .72, bloom: .16, pulse: .23, smoke: .74, smokeSize: .95, spotSize: .48, spots: 3,
    colors: ['#64c9ff', '#b192ff', '#ff9679'],
  },
  masthead: {
    speed: .78, frame: 8300, halo: 8, radius: 10, stroke: .85, intensity: .18,
    softness: .71, bloom: .15, pulse: .2, smoke: .62, smokeSize: .86, spotSize: .45, spots: 3,
    colors: ['#a6daff', '#bcb7ff', '#f6c2b0'],
  },
  prompt: {
    speed: .84, frame: 4660, halo: 22, radius: 24, stroke: 1, intensity: .19,
    softness: .6, bloom: .08, pulse: .21, smoke: .4, smokeSize: .9, spotSize: .47, spots: 2,
    colors: ['#527eda', '#8875d6', '#299bb6'],
  },
  workspace: {
    speed: .66, frame: 12100, halo: 7, radius: 7, stroke: .72, intensity: .17,
    softness: .68, bloom: .075, pulse: .17, smoke: .39, smokeSize: .98, spotSize: .43, spots: 2,
    colors: ['#5782cd', '#8c81c7', '#3597a7'],
  },
};

export function BorderScene({ variant }: { variant: BorderVariant }) {
  const { halo, radius, stroke, ...preset } = borders[variant];
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // Expand one canvas beyond the control. Paper measures margins against
  // the canvas, radius against the inner box and stroke against the short edge.
  const shortEdge = Math.min(width, height);
  const mx = halo / (width + 2 * halo);
  const my = halo / (height + 2 * halo);
  return <div
    ref={measure} className={`sail-pulse sail-pulse-${variant}`}
    aria-hidden="true"
    style={{ '--pulse-halo': `${halo}px` } as CSSProperties}
  >
    {shortEdge > 0 && <PulsingBorder
      {...preset} className="sail-pulse-renderer"
      fit="cover" scale={1} colorBack="#00000000"
      marginLeft={mx} marginRight={mx} marginTop={my} marginBottom={my}
      thickness={4 * stroke / (shortEdge + 2 * halo)} roundness={2 * radius / shortEdge}
      minPixelRatio={1.5} maxPixelCount={variant === 'prompt' ? 420000 : 60000}
    />}
  </div>;
}

// Remocn's shaders use these Paper Design components. Live speed replaces
// the frame-controlled Remotion clock used by the documentation examples.
export default function ShaderScene({ variant }: { variant: ShaderVariant }) {
  const shared = { width: '100%', height: '100%', minPixelRatio: 1, frame: 24000, fit: 'cover' as const, className: 'sail-shader-renderer' };
  // Remocn Smoke Ring defaults, with the speed from the requested preview URL.
  if (variant === 'hero') return <SmokeRing {...shared} speed={0.5} colorBack="#12121a" colors={smoke} radius={0.25} thickness={0.65} scale={0.8} maxPixelCount={600000} />;
  if (variant === 'automatic' || variant === 'manual') return <GrainGradient {...shared} colors={variant === 'automatic' ? mint : lavender} colorBack="#fafbf9" speed={0.3} softness={0.7} intensity={0.24} noise={0.12} shape="wave" maxPixelCount={240000} />;
  return <MeshGradient {...shared} colors={mist} speed={0.25} distortion={0.5} swirl={0.12} grainMixer={0.08} grainOverlay={0.035} maxPixelCount={180000} />;
}
