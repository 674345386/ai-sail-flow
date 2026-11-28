// deno run --allow-write scripts/prism-motion-smoke.mjs [directory for RGBA frames]
import assert from 'node:assert/strict';
import { createPrismRenderer, DEFAULT_PRISM_CONTROLS, traceOpticalBeam } from '../public/vendor/vgpu/prism-renderer.js';
import { sectionOf } from '../public/vendor/vgpu/prism-optics.js';
import { opticalControls, opticalScenes, sampleOpticalBeams } from '../public/previews/prism-motion/optical-scenes.js';

const width = 1061;
const height = 714;
const waves = [455, 480, 520, 565, 610, 650, 675];
const output = Deno.args[0];
if (output) await Deno.mkdir(output, { recursive: true });

const adapter = await navigator.gpu?.requestAdapter();
assert.ok(adapter, 'Native WebGPU adapter unavailable');
console.log(`WebGPU raw frames ${width}×${height} · ${adapter.info.description || 'native adapter'}`);

const window = Object.assign(new EventTarget(), {
  devicePixelRatio: 1,
  innerHeight: height,
  matchMedia: () => ({ matches: false }),
});
Object.assign(globalThis, {
  window,
  requestAnimationFrame: callback => setTimeout(() => callback(performance.now()), 16),
  cancelAnimationFrame: clearTimeout,
});

function crosses(a, b) {
  function side([p, q], [x, y]) {
    return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
  }
  return side(a, b[0]) * side(a, b[1]) < 0 && side(b, a[0]) * side(b, a[1]) < 0;
}

function verifyPaths(id, scene) {
  let shortestFan = Infinity;
  for (const fraction of [0, .25, .5, .75]) {
    const beams = sampleOpticalBeams(scene, fraction * scene.period);
    const paths = beams.map(beam => waves.map(wave => traceOpticalBeam(sectionOf(scene), beam, wave, scene.dispersion)));
    for (const [index, series] of paths.entries()) {
      const { edge } = beams[index];
      assert.ok(series.every(path => path && (edge === undefined || path.edges[0] === edge) &&
        path.bounces >= (scene.minimumBounces ?? 0)), `${id}: a sampled wavelength lost its path`);
      const [x, y] = series[0].direction;
      const [u, v] = series.at(-1).direction;
      const fan = Math.atan2(Math.abs(x * v - y * u), x * u + y * v) * 180 / Math.PI;
      assert.ok(fan >= 8, `${id}: the sampled fan is too narrow`);
      shortestFan = Math.min(shortestFan, fan);
    }
    if (id === 'cross') {
      assert.ok(crosses(paths[0][3].points, paths[1][3].points), `${id}: the center rays fail to intersect inside the glass`);
    }
  }
  return shortestFan;
}

function offscreenCanvas() {
  let device;
  let format;
  let texture;
  const rowBytes = 4 * width;
  const stride = Math.ceil(rowBytes / 256) * 256;
  const canvas = {
    width, height,
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0, right: width, bottom: height }),
    getContext(type) {
      if (type !== 'webgpu') return null;
      return {
        configure(options) { ({ device, format } = options); },
        unconfigure() { texture?.destroy(); texture = undefined; },
        getCurrentTexture() {
          texture ??= device.createTexture({
            format, size: [width, height], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
          });
          return texture;
        },
      };
    },
  };
  async function read() {
    // Let the renderer consume the queued lamp change and submit its frame.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    assert.ok(texture, 'Missing WebGPU frame');
    const buffer = device.createBuffer({ size: stride * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    try {
      const command = device.createCommandEncoder();
      command.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: stride }, [width, height]);
      device.queue.submit([command.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const source = new Uint8Array(buffer.getMappedRange());
      const rgba = new Uint8Array(rowBytes * height);
      for (let y = 0; y < height; y++) rgba.set(source.subarray(y * stride, y * stride + rowBytes), y * rowBytes);
      if (format.startsWith('bgra')) {
        for (let i = 0; i < rgba.length; i += 4) [rgba[i], rgba[i + 2]] = [rgba[i + 2], rgba[i]];
      }
      return rgba;
    } finally {
      buffer.destroy();
    }
  }
  return { canvas, read };
}

function countVisibleChange(a, b) {
  let colorful = 0;
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const [r, g, blue] = [a[i], a[i + 1], a[i + 2]];
    if (Math.max(r, g, blue) > 100 && Math.max(r, g, blue) - Math.min(r, g, blue) > 65) colorful++;
    if (Math.abs(r - b[i]) + Math.abs(g - b[i + 1]) + Math.abs(blue - b[i + 2]) > 75) changed++;
  }
  return { color: colorful / (width * height), motion: changed / (width * height) };
}

for (const [id, scene] of Object.entries(opticalScenes)) {
  const spread = verifyPaths(id, scene);
  const surface = offscreenCanvas();
  const renderer = createPrismRenderer({
    canvas: surface.canvas,
    initialMode: 'dark', initialQuality: 'high', interactive: false, ambientMotion: false,
    initialControls: opticalControls(DEFAULT_PRISM_CONTROLS, scene),
    fixedCamera: scene.camera, opticalScene: scene,
  });
  try {
    await renderer.ready;
    const start = await surface.read();
    renderer.setOpticalBeams(sampleOpticalBeams(scene, scene.period / 4));
    const end = await surface.read();
    const { color, motion } = countVisibleChange(start, end);
    assert.ok(color > .008, `${id}: insufficient visible chromatic output (${color})`);
    assert.ok(motion > .008, `${id}: insufficient visible animated change (${motion})`);
    if (output) {
      await Deno.writeFile(`${output}/${id}-start.rgba`, start);
      await Deno.writeFile(`${output}/${id}-turn.rgba`, end);
    }
    console.log(`${id} · ${scene.circle ? 'curved wall' : `${scene.polygon.length} sides`} · ${scene.beams.length} beams · ≥${spread.toFixed(1)}° fan · ${(100 * color).toFixed(1)}% chromatic · ${(100 * motion).toFixed(1)}% changed`);
    if (scene.circle) {
      const [lamp] = sampleOpticalBeams(scene, 0);
      renderer.setOpticalBeams([lamp]);
      renderer.setViewOrbit(110, -25);
      const profile = await surface.read();
      assert.ok(countVisibleChange(start, profile).motion > .06, 'The reverse orbit did not change the projected scene');
      if (output) await Deno.writeFile(`${output}/${id}-orbit.rgba`, profile);
      renderer.setViewOrbit(0, 0);
      assert.deepEqual(await surface.read(), start, 'Reset must recover the authored view');
      const adjusted = { ...lamp, heading: lamp.heading - 46, offset: .67 };
      renderer.setOpticalBeams([adjusted]);
      const redirected = await surface.read();
      assert.ok(countVisibleChange(start, redirected).motion > .025, 'The manual heading did not redirect the beam');
      renderer.setOpticalBeams([{ ...adjusted, power: 0 }]);
      const muted = await surface.read();
      assert.ok(countVisibleChange(muted, redirected).color < countVisibleChange(redirected, muted).color / 5,
        'Zero power must suppress the chromatic light');
      console.log('cylinder · 110° orbit and exact reset · manual direction and zero intensity verified');
    }
  } finally {
    renderer.dispose();
  }
}
