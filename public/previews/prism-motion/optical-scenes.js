function rotated(points, angle) {
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return points.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]);
}

// Face emitters use an edge, position, and incidence angle. Free emitters use
// an absolute heading in world XY and a fractional cross-section offset.
export const opticalScenes = {
  cylinder: {
    label: '圆柱玻璃',
    alt: '圆角透明玻璃圆柱，白光掠过圆弧侧壁后折射成虹光。',
    circle: { radius: .325 },
    depth: [.016, .47],
    camera: { distance: 1.30, angles: [17, 48], target: [0, 0, .24], framing: { scale: 1.02, offset: [0, -.04] } },
    dispersion: { base: 1.2, strength: .137 },
    falloff: .68,
    bloom: .64,
    period: 7.6,
    beams: [{ heading: 18, offset: .72, width: .030, power: 1.03, motion: { heading: 3, offset: .043, power: .15 } }],
  },
  octagon: {
    label: '八角晶体',
    alt: '对称八角玻璃晶体，两束白光沿镜像方向进入，从两侧打开虹光。',
    polygon: Array.from({ length: 8 }, (_, i) => {
      const angle = (i + .5) * Math.PI / 4;
      return [.36 * Math.cos(angle), .36 * Math.sin(angle)];
    }),
    depth: [.018, .315],
    camera: { distance: 1.33, angles: [0, 10], target: [0, 0, .12], framing: { scale: 1, offset: [0, .06] } },
    dispersion: { base: 1.2, strength: .109 },
    falloff: .68,
    bloom: .57,
    period: 8.4,
    beams: [
      { heading: -44, offset: -.43, width: .023, power: .86, motion: { heading: 1.3, offset: .024, power: .14 } },
      { heading: -136, offset: .43, width: .023, power: .86, motion: { heading: -1.3, offset: -.024, power: .14 } },
    ],
  },
  wedge: {
    label: '斜切虹瀑',
    alt: '一束白光从左上方照进斜切玻璃，彩虹向右下方打开。',
    polygon: rotated([[-.35, .16], [-.34, -.20], [.35, -.20], [-.08, .32]], -18),
    depth: [.012, .247],
    camera: { distance: 1.20, orbit: [-.76, -.12], framing: { scale: 1, offset: [-.12, .10] } },
    dispersion: { base: 1.2, strength: .085 },
    falloff: .76,
    bloom: .64,
    period: 7.6,
    beams: [{ edge: 0, at: .51, angle: 1.8, width: .024, power: 1, motion: { at: .049, angle: 2.2, power: .12 } }],
  },
  cross: {
    label: '双光交汇',
    alt: '两束白光从五边棱镜上方的两侧入射，在玻璃中相交，向两侧射出两片彩虹。',
    polygon: [[-.37, .17], [-.15, -.27], [.17, -.27], [.40, .14], [.02, .34]],
    depth: [.036, .278],
    camera: { distance: 1.39, orbit: [.48, -.45], framing: { scale: 1, offset: [-.02, .10] } },
    dispersion: { base: 1.2, strength: .115 },
    falloff: .68,
    bloom: .55,
    period: 8.2,
    beams: [
      { edge: 4, at: .60, angle: 18, width: .023, power: .78, motion: { at: .016, angle: 1.35, power: .35 } },
      { edge: 3, at: .52, angle: -9, width: .023, power: .78, motion: { at: .019, angle: 1.7, power: .35, phase: .5 } },
    ],
  },
  relay: {
    label: '六面折返',
    alt: '白光从右上方进入六边形晶体，经过内部反射后从顶部散出彩虹。',
    polygon: [[-.37, .075], [-.23, -.21], [.16, -.24], [.37, -.04], [.22, .23], [-.13, .27]],
    depth: [.014, .285],
    camera: { distance: 1.27, orbit: [.74, .45], framing: { scale: 1, offset: [.02, -.14] } },
    dispersion: { base: 1.2, strength: .085 },
    falloff: .64,
    bloom: .72,
    period: 6.4,
    beams: [{ edge: 3, at: .50, angle: 5, width: .024, power: .97, motion: { at: .047, angle: 3, width: .005, power: .17 } }],
    minimumBounces: 2,
  },
};

export function sampleOpticalBeams(scene, seconds) {
  return scene.beams.map(({ motion, ...beam }) => {
    if (!motion) return beam;
    const wave = Math.sin(2 * Math.PI * (seconds / scene.period + (motion.phase ?? 0)));
    const aim = beam.heading === undefined
      ? { at: beam.at + (motion.at ?? 0) * wave, angle: beam.angle + (motion.angle ?? 0) * wave }
      : { heading: beam.heading + (motion.heading ?? 0) * wave, offset: beam.offset + (motion.offset ?? 0) * wave };
    return {
      ...beam,
      ...aim,
      width: beam.width + (motion.width ?? 0) * wave,
      power: beam.power + (motion.power ?? 0) * wave,
    };
  });
}

export function opticalControls(defaults, scene) {
  return {
    ...defaults,
    cameraFov: 44,
    spectralDispersion: scene.dispersion,
    lightFade: { ...defaults.lightFade, rainbowFalloffRate: scene.falloff },
    postprocess: { ...defaults.postprocess, bloomStrength: scene.bloom },
  };
}
