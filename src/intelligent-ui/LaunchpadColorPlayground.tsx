import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Palette, RotateCcw, X } from 'lucide-react';

export type LaunchpadPalette = {
  base: string;
  primaryGlow: string;
  secondaryGlow: string;
  accent: string;
  intensity: number; // 0 - 100
  spread: number;    // 60 - 140 (%)
};

const STORAGE_KEY = 'sail-launchpad-palette:v1';

export const DEFAULT_LAUNCHPAD_PALETTE: LaunchpadPalette = {
  base: '#0b0c0f',
  primaryGlow: '#2c34a8',
  secondaryGlow: '#4a44d4',
  accent: '#4f5bd5',
  intensity: 56,
  spread: 100,
};

const PRESETS: { id: string; name: string; palette: LaunchpadPalette }[] = [
  { id: 'indigo', name: '极夜靛蓝', palette: DEFAULT_LAUNCHPAD_PALETTE },
  {
    id: 'violet',
    name: '赛博紫雾',
    palette: { base: '#0c0a14', primaryGlow: '#5b21b6', secondaryGlow: '#7c3aed', accent: '#8b5cf6', intensity: 54, spread: 104 },
  },
  {
    id: 'aurora',
    name: '极光青蓝',
    palette: { base: '#080e14', primaryGlow: '#0e7490', secondaryGlow: '#1d4ed8', accent: '#06b6d4', intensity: 50, spread: 108 },
  },
  {
    id: 'amber',
    name: '暖琥珀光',
    palette: { base: '#110d0a', primaryGlow: '#9a4a16', secondaryGlow: '#b45309', accent: '#d97706', intensity: 48, spread: 100 },
  },
  {
    id: 'rose',
    name: '玫瑰星云',
    palette: { base: '#120a10', primaryGlow: '#9d174d', secondaryGlow: '#6d28d9', accent: '#ec4899', intensity: 48, spread: 102 },
  },
  {
    id: 'obsidian',
    name: '极简纯黑',
    palette: { base: '#09090b', primaryGlow: '#27272a', secondaryGlow: '#3f3f46', accent: '#71717a', intensity: 28, spread: 90 },
  },
];

function isValidHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function readLaunchpadPalette(): LaunchpadPalette {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LAUNCHPAD_PALETTE;
    const parsed = JSON.parse(raw) as Partial<LaunchpadPalette>;
    return {
      base: isValidHex(parsed.base) ? parsed.base : DEFAULT_LAUNCHPAD_PALETTE.base,
      primaryGlow: isValidHex(parsed.primaryGlow) ? parsed.primaryGlow : DEFAULT_LAUNCHPAD_PALETTE.primaryGlow,
      secondaryGlow: isValidHex(parsed.secondaryGlow) ? parsed.secondaryGlow : DEFAULT_LAUNCHPAD_PALETTE.secondaryGlow,
      accent: isValidHex(parsed.accent) ? parsed.accent : DEFAULT_LAUNCHPAD_PALETTE.accent,
      intensity: typeof parsed.intensity === 'number' && Number.isFinite(parsed.intensity) ? Math.max(0, Math.min(100, parsed.intensity)) : DEFAULT_LAUNCHPAD_PALETTE.intensity,
      spread: typeof parsed.spread === 'number' && Number.isFinite(parsed.spread) ? Math.max(60, Math.min(140, parsed.spread)) : DEFAULT_LAUNCHPAD_PALETTE.spread,
    };
  } catch {
    return DEFAULT_LAUNCHPAD_PALETTE;
  }
}

export function writeLaunchpadPalette(palette: LaunchpadPalette) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(palette));
  } catch { /* ignore */ }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgba(hex: string, alpha: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function launchpadCssVars(palette: LaunchpadPalette): Record<string, string> {
  const k = palette.intensity / 100;
  const s = palette.spread / 100;
  const w1 = Math.round(680 * s);
  const h1 = Math.round(440 * s);
  const w2 = Math.round(460 * s);
  const h2 = Math.round(300 * s);
  const bg = `radial-gradient(${w1}px ${h1}px at 52% 56%, ${rgba(palette.primaryGlow, k)} 0%, ${rgba(palette.primaryGlow, k * 0.57)} 38%, ${rgba(palette.primaryGlow, k * 0.21)} 66%, transparent 84%), radial-gradient(${w2}px ${h2}px at 58% 48%, ${rgba(palette.secondaryGlow, k * 0.43)} 0%, transparent 72%), ${palette.base}`;
  return {
    '--launchpad-base': palette.base,
    '--launchpad-bg': bg,
    '--launchpad-accent': palette.accent,
    '--launchpad-accent-glow': rgba(palette.accent, 0.42),
    '--launchpad-accent-muted': rgba(palette.accent, 0.32),
  };
}

export function LaunchpadColorPlayground({
  palette,
  onChange,
}: {
  palette: LaunchpadPalette;
  onChange: (next: LaunchpadPalette) => void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const update = (patch: Partial<LaunchpadPalette>) => onChange({ ...palette, ...patch });

  const copyPalette = () => {
    const text = JSON.stringify(palette, null, 2);
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="iua-launchpad-playground" ref={containerRef}>
      <button
        type="button"
        className="iua-launchpad-playground-btn"
        aria-expanded={open}
        aria-label="背景颜色 Playground 配置"
        onClick={() => setOpen(v => !v)}
      >
        <Palette size={14} aria-hidden="true" />
        <span>颜色配置</span>
      </button>

      {open && (
        <div className="iua-launchpad-playground-panel" role="dialog" aria-label="Launchpad 颜色配置">
          <header className="iua-lp-head">
            <div>
              <strong>颜色 Playground</strong>
              <small>实时预览，自动保存到本地</small>
            </div>
            <button type="button" className="iua-lp-close" aria-label="关闭颜色配置" onClick={() => setOpen(false)}>
              <X size={14} aria-hidden="true" />
            </button>
          </header>

          <div className="iua-lp-section">
            <span className="iua-lp-label">预设色板</span>
            <div className="iua-lp-presets">
              {PRESETS.map(preset => {
                const active =
                  preset.palette.base === palette.base &&
                  preset.palette.primaryGlow === palette.primaryGlow &&
                  preset.palette.secondaryGlow === palette.secondaryGlow &&
                  preset.palette.accent === palette.accent;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`iua-lp-preset${active ? ' is-active' : ''}`}
                    onClick={() => onChange(preset.palette)}
                  >
                    <span
                      className="iua-lp-swatch"
                      style={{
                        background: `radial-gradient(circle at 65% 35%, ${preset.palette.secondaryGlow}, ${preset.palette.primaryGlow} 52%, ${preset.palette.base} 100%)`,
                      }}
                    />
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="iua-lp-section">
            <span className="iua-lp-label">自定义颜色</span>
            <div className="iua-lp-colors">
              {(
                [
                  ['base', '背景底色'],
                  ['primaryGlow', '主光晕色'],
                  ['secondaryGlow', '副光晕色'],
                  ['accent', '发送按钮色'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="iua-lp-color-row">
                  <span>{label}</span>
                  <div className="iua-lp-color-control">
                    <input
                      type="color"
                      value={palette[key]}
                      onChange={e => update({ [key]: e.target.value })}
                    />
                    <input
                      type="text"
                      value={palette[key]}
                      maxLength={7}
                      spellCheck={false}
                      onChange={e => {
                        const val = e.target.value.trim();
                        if (isValidHex(val)) update({ [key]: val });
                      }}
                    />
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="iua-lp-section">
            <label className="iua-lp-slider-row">
              <div>
                <span>光晕强度</span>
                <small>{palette.intensity}%</small>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={palette.intensity}
                onChange={e => update({ intensity: Number(e.target.value) })}
              />
            </label>
            <label className="iua-lp-slider-row">
              <div>
                <span>光晕范围</span>
                <small>{palette.spread}%</small>
              </div>
              <input
                type="range"
                min={60}
                max={140}
                value={palette.spread}
                onChange={e => update({ spread: Number(e.target.value) })}
              />
            </label>
          </div>

          <footer className="iua-lp-footer">
            <button type="button" onClick={() => onChange(DEFAULT_LAUNCHPAD_PALETTE)}>
              <RotateCcw size={13} aria-hidden="true" />
              <span>恢复默认</span>
            </button>
            <button type="button" className="is-primary" onClick={copyPalette}>
              {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              <span>{copied ? '已复制色值' : '复制色值'}</span>
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
