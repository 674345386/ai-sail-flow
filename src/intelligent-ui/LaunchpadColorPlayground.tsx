import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Palette } from 'lucide-react';
import type { PlaygroundDefaults } from '../../shared/landing-playground';
import LandingBackground from '../LandingBackground';
import { LAUNCHPAD_BACKGROUND_KEY } from '../landing-background-config';
import { launchpadBackgroundDefaults } from '../launchpad-background-defaults';

const enabledKey = `${LAUNCHPAD_BACKGROUND_KEY}-enabled`;
export const LAUNCHPAD_BG_UI_STORAGE_KEY = 'sail-launchpad-bg-ui-v1';

export function launchpadBackgroundEnabled() {
  try {
    const saved = localStorage.getItem(enabledKey);
    if (saved !== null) return saved === 'true';
  } catch { /* Use the release default when storage is unavailable. */ }
  return launchpadBackgroundDefaults.enabled ?? false;
}

const accessPath = '/api/launchpad-background/access';

async function saveDefaults(config: PlaygroundDefaults) {
  const { enabled, type, ambient, light, atmosphere } = config;
  const response = await fetch('/api/launchpad-background/defaults', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled, type, ambient, light, atmosphere }),
  });
  if (response.status !== 204) throw new Error('Could not save launchpad background defaults.');
}

export function LaunchpadColorPlayground({
  onBaseColorChange,
  renderToolbar,
}: {
  renderToolbar?: (palette: ReactNode) => ReactNode;
  onBaseColorChange?: (color: string) => void;
}) {
  const [enabled, setEnabled] = useState(launchpadBackgroundEnabled);
  const reportBaseColor = useCallback((color: string) => {
    onBaseColorChange?.(enabled ? color : '#ffffff');
  }, [enabled, onBaseColorChange]);
  const [open, setOpen] = useState(false);
  const [canSave, setCanSave] = useState(false);

  useEffect(() => {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) return;
    const controller = new AbortController();
    void fetch(accessPath, { signal: controller.signal }).then(async response => {
      if (response.ok && (await response.json()).canSave === true) setCanSave(true);
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  const palette = (
    <button
      type="button"
      className="iua-launchpad-playground-btn"
      aria-expanded={open}
      aria-controls="agent-background-controls"
      aria-label="颜色配置"
      title="颜色配置"
      onClick={() => setOpen(v => !v)}
    >
      <Palette size={14} aria-hidden="true" />
      <span>颜色配置</span>
    </button>
  );

  return (
    <>
      <div className="iua-launchpad-bg-host">
        <LandingBackground
          storageKey={LAUNCHPAD_BACKGROUND_KEY}
          uiStorageKey={LAUNCHPAD_BG_UI_STORAGE_KEY}
          onBaseColorChange={reportBaseColor}
          controlsOpen={open}
          onControlsClose={() => setOpen(false)}
          onSaveDefaults={canSave ? saveDefaults : undefined}
          backgroundEnabled={enabled}
          onBackgroundEnabledChange={next => {
            setEnabled(next);
            try { localStorage.setItem(enabledKey, String(next)); } catch { /* Session only. */ }
          }}
        />
      </div>
      {renderToolbar ? renderToolbar(palette) : <div className="iua-launchpad-playground">{palette}</div>}
    </>
  );
}
