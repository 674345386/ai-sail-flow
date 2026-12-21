import { useEffect, useState } from 'react';
import type { LandingModelSnapshot } from '../shared/landing-models';

export function useLandingModels() {
  const [snapshot, setSnapshot] = useState<LandingModelSnapshot>();
  useEffect(() => {
    const request = new AbortController();
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch('/api/landing-models', { signal: request.signal });
        if (!response.ok) return;
        const next: LandingModelSnapshot = await response.json();
        if (next.models?.length && Number.isFinite(Date.parse(next.updatedAt))) {
          setSnapshot(prior => prior?.updatedAt === next.updatedAt ? prior : next);
        }
      } catch { /* Stay on the last displayed snapshot while offline. */ }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5 * 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return { models: snapshot?.models ?? [], updatedAt: snapshot?.updatedAt };
}
