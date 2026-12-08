import { useState } from 'react';
import { Palette } from 'lucide-react';
import LandingBackground from '../LandingBackground';

export const LAUNCHPAD_BG_STORAGE_KEY = 'sail-launchpad-bg-v1';
export const LAUNCHPAD_BG_UI_STORAGE_KEY = 'sail-launchpad-bg-ui-v1';

export function LaunchpadColorPlayground({
  onBaseColorChange,
}: {
  onBaseColorChange?: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="iua-launchpad-bg-host">
        <LandingBackground
          storageKey={LAUNCHPAD_BG_STORAGE_KEY}
          uiStorageKey={LAUNCHPAD_BG_UI_STORAGE_KEY}
          onBaseColorChange={onBaseColorChange}
          controlsOpen={open}
          onControlsClose={() => setOpen(false)}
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
