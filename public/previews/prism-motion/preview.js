import { controlsForFrame, effects, fixedCamera, sampleEffect } from './scene.js';
import { opticalControls, opticalScenes, sampleOpticalBeams } from './optical-scenes.js';
import { describeLamp, opticalLamp, sectionOf } from '../../vendor/vgpu/prism-optics.js';

const stage = document.querySelector('.stage');
const poster = stage.querySelector('img');
const trianglePoster = { src: poster.getAttribute('src'), alt: poster.alt };
const newEffects = document.querySelector('[data-optical-effects]');
for (const [name, scene] of Object.entries(opticalScenes)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.effect = name;
  button.textContent = scene.label;
  newEffects.append(button);
}
const controls = document.querySelectorAll('[data-effect]');
const play = document.querySelector('#play');
const resetView = document.querySelector('#reset-view');
const orbitHint = document.querySelector('#orbit-hint');
const lightPanel = document.querySelector('.light-panel');
const lightFields = document.querySelector('#light-fields');
const lightChoice = document.querySelector('#light-choice');
const lightPicker = document.querySelector('#active-light');
const restoreLight = document.querySelector('#restore-light');
const sliders = [...document.querySelectorAll('[data-light-param]')].map(input => ({
  input, output: input.parentElement.querySelector('output'), key: input.dataset.lightParam,
  scale: input.dataset.lightParam === 'heading' ? 1 : 100,
  unit: input.dataset.lightParam === 'heading' ? '°' : '%',
}));
const status = document.querySelector('#status');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const available = new Set([...effects, ...Object.keys(opticalScenes)]);

const requestedEffect = new URL(location.href).searchParams.get('effect');
let effect = available.has(requestedEffect) ? requestedEffect : 'breath';
let playing = !motion.matches;
let renderer;
let rendererLibrary;
let defaults;
let describeTriangleLamp;
let sceneKey;
let generation = 0;
let ready = false;
let frameId = 0;
let lastSample = 0;
let seconds = 0;
let previous;
let overrides = [];
let appliedOverrides;
let triangleOverride;
let viewOrbit = [0, 0];
let drag;

function editableLamp(index) {
  if (overrides[index]) return overrides[index];
  const optical = opticalScenes[effect];
  if (optical) {
    const beam = sampleOpticalBeams(optical, seconds)[index];
    const section = sectionOf(optical);
    return describeLamp(section, opticalLamp(section, beam), beam.power);
  }
  const frame = sampleEffect(effect, seconds);
  return describeTriangleLamp(frame.arc, frame.target, controlsForFrame(defaults, frame));
}

function syncLightPanel() {
  if (!ready || !lightPanel.open) return;
  const index = lightPicker.selectedIndex;
  const beam = editableLamp(index);
  for (const { input, output, key, scale, unit } of sliders) {
    const value = Math.round(beam[key] * scale);
    input.value = String(value);
    output.value = `${value}${unit}`;
    input.setAttribute('aria-valuetext', output.value);
  }
  restoreLight.disabled = !overrides[index];
}

function enableInteraction(enabled) {
  stage.tabIndex = enabled ? 0 : -1;
  orbitHint.hidden = !enabled;
  resetView.disabled = !enabled;
  lightFields.disabled = !enabled;
}

function paint() {
  syncLightPanel();
  const optical = opticalScenes[effect];
  if (optical) {
    if (!overrides.every(Boolean) || appliedOverrides !== overrides) {
      const animated = sampleOpticalBeams(optical, seconds);
      renderer.setOpticalBeams(animated.map((beam, index) => overrides[index] ?? beam));
      appliedOverrides = overrides;
    }
    return;
  }
  const manual = overrides[0];
  const frame = sampleEffect(effect, seconds);
  const next = manual ? { ...frame, opacity: 1 } : frame;
  if (!previous || next.opacity !== previous.opacity || next.bloom !== previous.bloom || next.dispersion !== previous.dispersion) {
    renderer.setControls(controlsForFrame(defaults, next));
  }
  if (!manual && (triangleOverride || !previous || next.arc !== previous.arc || next.target !== previous.target)) {
    renderer.setLampAim(next.arc, next.target);
  }
  if (manual !== triangleOverride) {
    renderer.setOpticalBeams(manual ? [manual] : undefined);
    triangleOverride = manual;
  }
  previous = next;
}

function tick(now) {
  const elapsed = now - lastSample;
  if (elapsed >= 32) {
    seconds += Math.min(elapsed, 100) / 1000;
    lastSample = now;
    try {
      paint();
    } catch (error) {
      showPoster(error);
    }
  }
  frameId = ready && playing && !document.hidden ? requestAnimationFrame(tick) : 0;
}

function stopClock() {
  cancelAnimationFrame(frameId);
  frameId = 0;
}

function syncClock() {
  play.textContent = playing ? '暂停' : '播放';
  if (!ready || !playing || document.hidden) {
    stopClock();
  } else if (!frameId) {
    lastSample = performance.now();
    frameId = requestAnimationFrame(tick);
  }
}

function showPoster(error) {
  ready = false;
  stopClock();
  renderer?.dispose();
  renderer = undefined;
  stage.removeAttribute('data-ready');
  play.disabled = true;
  enableInteraction(false);
  status.textContent = 'WebGPU 无法启动，正在显示静态预览。';
  if (error) console.warn('Prism preview could not start.', error);
}

async function mountScene(optical) {
  const request = ++generation;
  ready = false;
  previous = undefined;
  appliedOverrides = undefined;
  triangleOverride = undefined;
  viewOrbit = [0, 0];
  stopClock();
  renderer?.dispose();
  renderer = undefined;
  stage.removeAttribute('data-ready');
  play.disabled = true;
  enableInteraction(false);
  if (!navigator.gpu) {
    showPoster();
    return;
  }

  status.textContent = '';
  try {
    rendererLibrary ??= import('../../vendor/vgpu/prism-renderer.js');
    const { createPrismRenderer, DEFAULT_PRISM_CONTROLS, describeTriangleLamp: describeLegacy } = await rendererLibrary;
    if (request !== generation) return;
    defaults = DEFAULT_PRISM_CONTROLS;
    describeTriangleLamp = describeLegacy;

    // The previous surface can finish disposing after a switch. Give each
    // scene its own WebGPU canvas so that it cannot unconfigure the new one.
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    stage.querySelector('canvas').replaceWith(canvas);
    const current = createPrismRenderer({
      canvas,
      initialMode: 'dark',
      initialQuality: 'auto',
      initialControls: optical ? opticalControls(defaults, optical) : controlsForFrame(defaults, sampleEffect(effect, 0)),
      fixedCamera: optical?.camera ?? fixedCamera,
      opticalScene: optical,
      interactive: false,
      ambientMotion: false,
      onError(error) { if (request === generation && renderer) showPoster(error); },
    });
    renderer = current;
    await current.ready;
    if (request !== generation || renderer !== current) return;
    ready = true;
    enableInteraction(true);
    paint();
    requestAnimationFrame(() => {
      if (ready && renderer === current) stage.dataset.ready = 'true';
    });
    play.disabled = false;
    syncClock();
  } catch (error) {
    if (request === generation && !status.textContent) showPoster(error);
  }
}

function selectEffect(name) {
  effect = name;
  seconds = 0;
  for (const button of controls) button.setAttribute('aria-pressed', String(button.dataset.effect === name));
  const optical = opticalScenes[name];
  overrides = Array(optical?.beams.length ?? 1).fill(undefined);
  lightPicker.replaceChildren(...overrides.map((_, index) => new Option(`光源 ${index + 1}`, String(index))));
  lightChoice.hidden = overrides.length < 2;
  const nextScene = optical ? name : 'triangle';
  if (sceneKey !== nextScene) {
    sceneKey = nextScene;
    poster.src = optical ? `./posters/${name}.webp` : trianglePoster.src;
    poster.alt = optical?.alt ?? trianglePoster.alt;
    void mountScene(optical);
  } else if (ready) {
    paint();
  }
}

for (const button of controls) {
  button.addEventListener('click', () => {
    selectEffect(button.dataset.effect);
    const url = new URL(location.href);
    url.searchParams.set('effect', effect);
    history.replaceState(null, '', url);
  });
}

play.addEventListener('click', () => {
  playing = !playing;
  syncClock();
});

function moveView(yaw, pitch) {
  if (!ready) return;
  viewOrbit = renderer.setViewOrbit(yaw, pitch) ?? viewOrbit;
}

resetView.addEventListener('click', () => moveView(0, 0));
stage.addEventListener('pointerdown', event => {
  if (!ready || drag || !event.isPrimary || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  stage.setPointerCapture(event.pointerId);
  stage.focus({ preventScroll: true });
  stage.dataset.dragging = 'true';
  event.preventDefault();
});
stage.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  moveView(viewOrbit[0] - (event.clientX - drag.x) * .42, viewOrbit[1] + (event.clientY - drag.y) * .38);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
stage.addEventListener('lostpointercapture', event => {
  if (drag?.id !== event.pointerId) return;
  drag = undefined;
  stage.removeAttribute('data-dragging');
});
stage.addEventListener('keydown', event => {
  const delta = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[event.key];
  if (!ready || !delta) return;
  event.preventDefault();
  moveView(viewOrbit[0] + delta[0], viewOrbit[1] + delta[1]);
});

lightPanel.addEventListener('toggle', syncLightPanel);
lightPicker.addEventListener('change', syncLightPanel);
for (const { input, key, scale } of sliders) {
  input.addEventListener('input', () => {
    if (!ready) return;
    const index = lightPicker.selectedIndex;
    overrides = overrides.with(index, { ...editableLamp(index), [key]: input.valueAsNumber / scale });
    paint();
  });
}
restoreLight.addEventListener('click', () => {
  overrides = overrides.with(lightPicker.selectedIndex, undefined);
  paint();
});
motion.addEventListener('change', (event) => {
  playing = !event.matches;
  syncClock();
});
document.addEventListener('visibilitychange', syncClock);
window.addEventListener('pagehide', (event) => {
  stopClock();
  if (!event.persisted) {
    generation++;
    renderer?.dispose();
  }
});
window.addEventListener('pageshow', syncClock);
selectEffect(effect);
syncClock();
