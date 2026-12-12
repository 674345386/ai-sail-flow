import { useEffect, useState } from 'react';
import { Palette } from 'lucide-react';
import type { PlaygroundDefaults } from '../../shared/landing-playground';
import LandingBackground from '../LandingBackground';

export const LAUNCHPAD_BG_STORAGE_KEY = 'sail-launchpad-bg-v1';
export const LAUNCHPAD_BG_UI_STORAGE_KEY = 'sail-launchpad-bg-ui-v1';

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
}: {
  onBaseColorChange?: (color: string) => void;
}) {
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

  return (
    <>
      <div className="iua-launchpad-bg-host">
        <LandingBackground
          storageKey={LAUNCHPAD_BG_STORAGE_KEY}
          uiStorageKey={LAUNCHPAD_BG_UI_STORAGE_KEY}
          onBaseColorChange={onBaseColorChange}
          controlsOpen={open}
          onControlsClose={() => setOpen(false)}
          onSaveDefaults={canSave ? saveDefaults : undefined}
          backgroundEnabled
        />
      </div>
      <div className="iua-launchpad-playground">
        <button
          type="button"
          className="iua-launchpad-playground-btn"
          aria-expanded={open}
          aria-controls="agent-background-controls"
          aria-label="打开 Background 调色板"
          onClick={() => setOpen(v => !v)}
        >
          <Palette size={14} aria-hidden="true" />
          <span>颜色配置</span>
        </button>
      </div>
    </>
  );
}
