import { useCallback, useEffect, useRef, useState } from 'react';

const SEASONAL_SNOW_KEY = 'sail-agent-seasonal-snow';
const SEASONAL_SNOW_EVENT = 'sail-seasonal-snow-change';

function readSeasonalSnow(): boolean {
  try { return localStorage.getItem(SEASONAL_SNOW_KEY) !== 'false'; }
  catch { return true; }
}

export function useSeasonalSnow(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(readSeasonalSnow);
  useEffect(() => {
    const sync = () => setEnabledState(readSeasonalSnow());
    const onStorage = (event: StorageEvent) => {
      if (event.key === SEASONAL_SNOW_KEY) sync();
    };
    window.addEventListener(SEASONAL_SNOW_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SEASONAL_SNOW_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    try { localStorage.setItem(SEASONAL_SNOW_KEY, String(next)); } catch { /* ignore */ }
    window.dispatchEvent(new Event(SEASONAL_SNOW_EVENT));
  }, []);
  return [enabled, setEnabled];
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vxBase: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  opacity: number;
  isCrystal: boolean;
  angle: number;
  spin: number;
}

const CANVAS_HEIGHT = 128;
const BASE_Y_OFFSET = 10; // Overlap onto top rim of composer frame
const DRIFT_SEGMENTS = 96;

function buildBaseDrift(segments: number): Float32Array {
  const arr = new Float32Array(segments + 1);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    // Smooth taper at left and right rounded corners
    const edgeFade = Math.sin(Math.min(1, t / 0.09) * (Math.PI / 2))
      * Math.sin(Math.min(1, (1 - t) / 0.09) * (Math.PI / 2));
    // Layered organic snowbank waves
    const mound =
      4.4
      + Math.sin(t * Math.PI * 5.2 + 0.4) * 1.45
      + Math.sin(t * Math.PI * 13.7 + 1.9) * 0.85
      + Math.cos(t * Math.PI * 23.1 + 0.7) * 0.55
      + Math.sin(t * Math.PI * 39.0 + 2.4) * 0.28;
    arr[i] = Math.max(0, mound * edgeFade);
  }
  return arr;
}

function drawSnowflakeCrystal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number,
  opacity: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = `rgba(130, 184, 242, ${opacity.toFixed(3)})`;
  ctx.lineWidth = Math.max(0.75, r * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.moveTo(0, 0);
    ctx.lineTo(cos * r, sin * r);
    // Tiny crystalline chevron branches at 62% of arm length
    const bx = cos * r * 0.6;
    const by = sin * r * 0.6;
    const branchLen = r * 0.34;
    const a1 = a + 0.65;
    const a2 = a - 0.65;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a1) * branchLen, by + Math.sin(a1) * branchLen);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a2) * branchLen, by + Math.sin(a2) * branchLen);
  }
  ctx.stroke();
  // Soft luminous center
  ctx.fillStyle = `rgba(218, 236, 255, ${(opacity * 0.9).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.6, r * 0.2), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSoftFlake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  opacity: number,
) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 1.45);
  grad.addColorStop(0, `rgba(142, 192, 246, ${opacity.toFixed(3)})`);
  grad.addColorStop(0.55, `rgba(180, 214, 250, ${(opacity * 0.55).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(210, 232, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
  ctx.fill();
}

export function AgentSeasonalSnow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let width = Math.max(240, canvas.clientWidth || 640);
    const height = CANVAS_HEIGHT;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const nextWidth = Math.max(240, canvas.clientWidth || 640);
      const nextW = Math.round(nextWidth * dpr);
      const nextH = Math.round(height * dpr);
      width = nextWidth;
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resize();

    const baseDrift = buildBaseDrift(DRIFT_SEGMENTS);
    const extraDrift = new Float32Array(DRIFT_SEGMENTS + 1);

    const createFlake = (randomY: boolean): Flake => {
      const isCrystal = Math.random() < 0.36;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * (height - BASE_Y_OFFSET - 8) : -4 - Math.random() * 16,
        r: isCrystal ? 2.5 + Math.random() * 1.9 : 1.15 + Math.random() * 1.55,
        vy: isCrystal ? 11 + Math.random() * 11 : 14 + Math.random() * 16,
        vxBase: (Math.random() - 0.5) * 4.5,
        swayAmp: 6 + Math.random() * 12,
        swayFreq: 0.45 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        opacity: isCrystal ? 0.46 + Math.random() * 0.36 : 0.32 + Math.random() * 0.44,
        isCrystal,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.85,
      };
    };

    const flakeCount = Math.max(28, Math.min(48, Math.round(width / 18)));
    const flakes: Flake[] = Array.from({ length: flakeCount }, () => createFlake(true));

    const drawDrift = () => {
      const marginX = 20;
      const span = Math.max(40, width - marginX * 2);
      const baselineY = height - BASE_Y_OFFSET + 2;

      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= DRIFT_SEGMENTS; i++) {
        const t = i / DRIFT_SEGMENTS;
        const x = marginX + t * span;
        const h = baseDrift[i] + extraDrift[i];
        pts.push({ x, y: baselineY - h });
      }

      // Soft snowy fill body
      ctx.beginPath();
      ctx.moveTo(pts[0].x, baselineY + 3);
      ctx.lineTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const xc = (pts[i].x + pts[i + 1].x) * 0.5;
        const yc = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.lineTo(last.x, baselineY + 3);
      ctx.closePath();

      const fillGrad = ctx.createLinearGradient(0, baselineY - 10, 0, baselineY + 3);
      fillGrad.addColorStop(0, 'rgba(218, 236, 255, 0.92)');
      fillGrad.addColorStop(0.42, 'rgba(242, 248, 255, 0.97)');
      fillGrad.addColorStop(1, 'rgba(255, 255, 255, 0.98)');
      ctx.fillStyle = fillGrad;
      ctx.fill();

      // Delicate ice-blue upper contour highlight
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const xc = (pts[i].x + pts[i + 1].x) * 0.5;
        const yc = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
      }
      ctx.lineTo(last.x, last.y);

      const strokeGrad = ctx.createLinearGradient(marginX, 0, width - marginX, 0);
      strokeGrad.addColorStop(0, 'rgba(154, 194, 240, 0.18)');
      strokeGrad.addColorStop(0.08, 'rgba(148, 192, 242, 0.82)');
      strokeGrad.addColorStop(0.5, 'rgba(164, 204, 246, 0.88)');
      strokeGrad.addColorStop(0.92, 'rgba(148, 192, 242, 0.82)');
      strokeGrad.addColorStop(1, 'rgba(154, 194, 240, 0.18)');
      ctx.strokeStyle = strokeGrad;
      ctx.lineWidth = 1.65;
      ctx.lineCap = 'round';
      ctx.stroke();
    };

    const renderFrame = (dt: number, elapsed: number) => {
      ctx.clearRect(0, 0, width, height);
      const marginX = 20;
      const span = Math.max(40, width - marginX * 2);
      const baselineY = height - BASE_Y_OFFSET + 2;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (!reducedMotion) {
          f.y += f.vy * dt;
          f.x += (f.vxBase + Math.sin(elapsed * f.swayFreq + f.phase) * f.swayAmp * 0.55) * dt;
          f.angle += f.spin * dt;
        }

        if (f.x < -8) f.x = width + 6;
        else if (f.x > width + 8) f.x = -6;

        // Compute local snowdrift height at flake's x
        const norm = (f.x - marginX) / span;
        const segIdx = Math.max(0, Math.min(DRIFT_SEGMENTS, Math.round(norm * DRIFT_SEGMENTS)));
        const localSurfaceY = norm >= 0 && norm <= 1
          ? baselineY - (baseDrift[segIdx] + extraDrift[segIdx])
          : baselineY;

        // Fade smoothly in at top and softly as flake touches snowbank
        const fadeIn = Math.min(1, Math.max(0, (f.y + 4) / 24));
        const fadeOut = Math.min(1, Math.max(0, (localSurfaceY - f.y + 6) / 14));
        const alpha = f.opacity * fadeIn * fadeOut;

        if (alpha > 0.02) {
          if (f.isCrystal) {
            drawSnowflakeCrystal(ctx, f.x, f.y, f.r, f.angle, alpha);
          } else {
            drawSoftFlake(ctx, f.x, f.y, f.r, alpha);
          }
        }

        // Settle onto snowdrift and respawn above
        if (!reducedMotion && f.y >= localSurfaceY + 1) {
          if (norm > 0.04 && norm < 0.96) {
            for (let k = -2; k <= 2; k++) {
              const idx = segIdx + k;
              if (idx >= 0 && idx <= DRIFT_SEGMENTS) {
                const weight = k === 0 ? 0.16 : Math.abs(k) === 1 ? 0.1 : 0.04;
                extraDrift[idx] = Math.min(2.6, extraDrift[idx] + weight);
              }
            }
          }
          flakes[i] = createFlake(false);
        }
      }

      // Very gentle snow settling so the ridge stays organic and never overgrows
      if (!reducedMotion && dt > 0) {
        const decay = 0.03 * dt;
        for (let i = 0; i <= DRIFT_SEGMENTS; i++) {
          if (extraDrift[i] > 0) extraDrift[i] = Math.max(0, extraDrift[i] - decay);
        }
      }

      drawDrift();
    };

    renderFrame(0, 0);
    if (reducedMotion) {
      const ro = new ResizeObserver(() => {
        resize();
        renderFrame(0, 0);
      });
      ro.observe(canvas);
      return () => ro.disconnect();
    }

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const tick = (now: number) => {
      if (!document.hidden) {
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        const elapsed = (now - startTime) / 1000;
        renderFrame(dt, elapsed);
      }
      lastTime = now;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="iua-v2-snow-canvas"
      aria-hidden="true"
    />
  );
}

export function SidebarSeasonalSnow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let width = Math.max(56, canvas.clientWidth || 220);
    let height = Math.max(240, canvas.clientHeight || 720);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const nextWidth = Math.max(56, canvas.clientWidth || 220);
      const nextHeight = Math.max(240, canvas.clientHeight || 720);
      const nextW = Math.round(nextWidth * dpr);
      const nextH = Math.round(nextHeight * dpr);
      width = nextWidth;
      height = nextHeight;
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resize();

    const createFlake = (randomY: boolean): Flake => {
      const isCrystal = Math.random() < 0.34;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -6 - Math.random() * 20,
        r: isCrystal ? 2.4 + Math.random() * 1.8 : 1.1 + Math.random() * 1.5,
        vy: isCrystal ? 11 + Math.random() * 11 : 14 + Math.random() * 15,
        vxBase: (Math.random() - 0.5) * 3.8,
        swayAmp: 5 + Math.random() * 10,
        swayFreq: 0.4 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        opacity: isCrystal ? 0.36 + Math.random() * 0.32 : 0.24 + Math.random() * 0.36,
        isCrystal,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.75,
      };
    };

    const count = width <= 80 ? 10 : 24;
    const flakes: Flake[] = Array.from({ length: count }, () => createFlake(true));

    const renderFrame = (dt: number, elapsed: number) => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (!reducedMotion) {
          f.y += f.vy * dt;
          f.x += (f.vxBase + Math.sin(elapsed * f.swayFreq + f.phase) * f.swayAmp * 0.5) * dt;
          f.angle += f.spin * dt;
        }
        if (f.x < -8) f.x = width + 6;
        else if (f.x > width + 8) f.x = -6;
        if (f.y > height + 8) {
          flakes[i] = createFlake(false);
          continue;
        }
        const fadeIn = Math.min(1, Math.max(0, (f.y + 6) / 30));
        const fadeOut = Math.min(1, Math.max(0, (height - f.y) / 48));
        const alpha = f.opacity * fadeIn * fadeOut;
        if (alpha > 0.02) {
          if (f.isCrystal) drawSnowflakeCrystal(ctx, f.x, f.y, f.r, f.angle, alpha);
          else drawSoftFlake(ctx, f.x, f.y, f.r, alpha);
        }
      }
    };

    renderFrame(0, 0);
    if (reducedMotion) {
      const ro = new ResizeObserver(() => {
        resize();
        renderFrame(0, 0);
      });
      ro.observe(canvas);
      return () => ro.disconnect();
    }

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const tick = (now: number) => {
      if (!document.hidden) {
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        const elapsed = (now - startTime) / 1000;
        renderFrame(dt, elapsed);
      }
      lastTime = now;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="sidebar-snow-canvas"
      aria-hidden="true"
    />
  );
}
