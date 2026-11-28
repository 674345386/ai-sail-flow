// Fitted to the supplied 2122 × 1428 reference with the vendor prism mesh.
// Orbit is expressed in the renderer's ±3.5° range and offsets in clip space.
export const fixedCamera = {
  distance: 0.98016,
  orbit: [0.27983, 0.0365],
  framing: { scale: 1, offset: [0.08595, -0.33562] },
};

const baseline = {
  arc: 0.49151,
  target: 0.64056,
  opacity: 1,
  bloom: 0.6,
  dispersion: 0.1,
};

export const effects = ['breath', 'sweep', 'spectrum'];

export function sampleEffect(effect, seconds) {
  const phase = 2 * Math.PI * seconds;

  if (effect === 'sweep') {
    const swing = Math.sin(phase / 7.2);
    return {
      ...baseline,
      arc: baseline.arc + 0.07 * swing,
      target: baseline.target + 0.085 * swing,
    };
  }

  if (effect === 'spectrum') {
    const opening = (1 - Math.cos(phase / 6.8)) / 2;
    return { ...baseline, dispersion: 0.06 + 0.051 * opening };
  }

  const brightness = (1 + Math.cos(phase / 5.6)) / 2;
  return { ...baseline, opacity: 0.79 + 0.21 * brightness, bloom: 0.32 + 0.28 * brightness };
}

export function controlsForFrame(defaults, frame) {
  return {
    ...defaults,
    cameraFov: 44,
    beamMouseY: { top: 35, bottom: 85 },
    spectralDispersion: { base: 1.2, strength: frame.dispersion },
    lightFade: { ...defaults.lightFade, beamOpacity: frame.opacity, rainbowFalloffRate: 1.05 },
    postprocess: { ...defaults.postprocess, bloomStrength: frame.bloom },
  };
}
