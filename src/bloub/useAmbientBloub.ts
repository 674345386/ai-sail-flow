import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExpressionId } from './bot/expressions';
import type { StateId } from './bot/states';

export type AmbientBloubMode = 'subtle' | 'expressive';

interface AmbientBeat {
  state: StateId;
  expression?: ExpressionId;
  durationMs: number;
}

interface AmbientMotif {
  id: string;
  weight: number;
  build: (baseExpression: ExpressionId) => AmbientBeat[];
}

const FRIENDLY_EXPRESSIONS: ExpressionId[] = [
  'curieux',
  'heureux',
  'attentif',
  'fier',
  'surpris',
  'timide',
  'excite',
  'hilare',
  'blase',
];

function randBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickOne<T>(items: readonly T[], exclude?: T): T {
  const pool = exclude !== undefined && items.length > 1
    ? items.filter(item => item !== exclude)
    : items;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

function pickWeighted(motifs: readonly AmbientMotif[], lastId: string | null): AmbientMotif {
  const pool = lastId && motifs.length > 1
    ? motifs.filter(item => item.id !== lastId)
    : motifs;
  const total = pool.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.random() * total;
  for (const item of pool) {
    cursor -= item.weight;
    if (cursor <= 0) return item;
  }
  return pool[pool.length - 1]!;
}

const SUBTLE_MOTIFS: AmbientMotif[] = [
  {
    id: 'expr-shift',
    weight: 34,
    build: base => [{
      state: 'idle',
      expression: pickOne(FRIENDLY_EXPRESSIONS, base),
      durationMs: Math.round(randBetween(2500, 4200)),
    }],
  },
  {
    id: 'wink',
    weight: 18,
    build: () => [{ state: 'wink', durationMs: Math.round(randBetween(1500, 2000)) }],
  },
  {
    id: 'wide-curious',
    weight: 14,
    build: base => [
      { state: 'wide', durationMs: Math.round(randBetween(1500, 2000)) },
      ...(Math.random() < 0.45
        ? [{
          state: 'idle' as const,
          expression: pickOne(['curieux', 'heureux', 'surpris'] as const, base),
          durationMs: Math.round(randBetween(1800, 2800)),
        }]
        : []),
    ],
  },
  {
    id: 'swirl-glance',
    weight: 12,
    build: base => [
      {
        state: 'swirl',
        expression: pickOne(['heureux', 'curieux', 'excite', 'fier'] as const, base),
        durationMs: 1450,
      },
      {
        state: 'idle',
        expression: pickOne(['heureux', 'fier', 'curieux'] as const, base),
        durationMs: Math.round(randBetween(1600, 2400)),
      },
    ],
  },
  {
    id: 'morph-egg',
    weight: 6,
    build: () => [{ state: 'egg', durationMs: Math.round(randBetween(1700, 2200)) }],
  },
  {
    id: 'morph-hex',
    weight: 5,
    build: () => [{ state: 'hexagon', durationMs: Math.round(randBetween(1600, 2100)) }],
  },
  {
    id: 'thinking-spark',
    weight: 5,
    build: base => [
      { state: 'thinking', durationMs: 2100 },
      {
        state: 'idle',
        expression: pickOne(['heureux', 'excite', 'fier'] as const, base),
        durationMs: Math.round(randBetween(1600, 2400)),
      },
    ],
  },
  {
    id: 'orbit-spin',
    weight: 3,
    build: () => [{ state: 'orbit', durationMs: 2900 }],
  },
  {
    id: 'burst-pop',
    weight: 2,
    build: () => [{ state: 'burst', durationMs: 2650 }],
  },
  {
    id: 'comet-arc',
    weight: 2,
    build: () => [{ state: 'comet', durationMs: 2550 }],
  },
];

const EXPRESSIVE_MOTIFS: AmbientMotif[] = [
  {
    id: 'wink-smile',
    weight: 20,
    build: base => [
      { state: 'wink', durationMs: 1550 },
      {
        state: 'idle',
        expression: pickOne(['heureux', 'hilare', 'fier'] as const, base),
        durationMs: Math.round(randBetween(1800, 2600)),
      },
    ],
  },
  {
    id: 'expr-shift',
    weight: 18,
    build: base => [{
      state: 'idle',
      expression: pickOne(FRIENDLY_EXPRESSIONS, base),
      durationMs: Math.round(randBetween(2200, 3400)),
    }],
  },
  {
    id: 'swirl-greet',
    weight: 15,
    build: base => [
      {
        state: 'swirl',
        expression: pickOne(['heureux', 'excite', 'curieux'] as const, base),
        durationMs: 1450,
      },
      { state: 'wink', durationMs: 1400 },
    ],
  },
  {
    id: 'wide-peek',
    weight: 12,
    build: base => [
      { state: 'wide', durationMs: 1750 },
      {
        state: 'idle',
        expression: pickOne(['curieux', 'surpris', 'heureux'] as const, base),
        durationMs: 2000,
      },
    ],
  },
  {
    id: 'thinking-burst',
    weight: 9,
    build: () => [
      { state: 'thinking', durationMs: 2100 },
      { state: 'burst', durationMs: 2650 },
    ],
  },
  {
    id: 'orbit-show',
    weight: 8,
    build: () => [{ state: 'orbit', durationMs: 3000 }],
  },
  {
    id: 'play-swoosh',
    weight: 6,
    build: () => [{ state: 'play', durationMs: 2100 }],
  },
  {
    id: 'comet-streak',
    weight: 6,
    build: () => [{ state: 'comet', durationMs: 2550 }],
  },
  {
    id: 'shape-dance',
    weight: 6,
    build: () => (
      Math.random() < 0.5
        ? [{ state: 'egg', durationMs: 1750 }]
        : [{ state: 'hexagon', durationMs: 1650 }]
    ),
  },
];

const REACTION_MOTIFS: AmbientMotif[] = [
  {
    id: 'react-wink',
    weight: 30,
    build: () => [{ state: 'wink', durationMs: 1450 }],
  },
  {
    id: 'react-swirl',
    weight: 28,
    build: base => [{
      state: 'swirl',
      expression: pickOne(['heureux', 'excite', 'curieux'] as const, base),
      durationMs: 1400,
    }],
  },
  {
    id: 'react-wide',
    weight: 20,
    build: () => [{ state: 'wide', durationMs: 1550 }],
  },
  {
    id: 'react-burst',
    weight: 12,
    build: () => [{ state: 'burst', durationMs: 2550 }],
  },
  {
    id: 'react-orbit',
    weight: 10,
    build: () => [{ state: 'orbit', durationMs: 2750 }],
  },
];

export function useAmbientBloub({
  enabled,
  mode = 'subtle',
  baseState = 'idle',
  baseExpression,
  pulse = 0,
}: {
  enabled: boolean;
  mode?: AmbientBloubMode;
  baseState?: StateId;
  baseExpression: ExpressionId;
  pulse?: number;
}): { state: StateId; expression: ExpressionId } {
  const [override, setOverride] = useState<{ state: StateId; expression?: ExpressionId } | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastMotifRef = useRef<string | null>(null);
  const baseExprRef = useRef(baseExpression);
  const modeRef = useRef(mode);
  const enabledRef = useRef(enabled);
  const lastPulseRef = useRef(pulse);

  baseExprRef.current = baseExpression;
  modeRef.current = mode;
  enabledRef.current = enabled;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const runBeatsRef = useRef<(beats: AmbientBeat[], index: number) => void>(() => {});

  const scheduleNextRest = useCallback((initial = false) => {
    clearTimer();
    if (!enabledRef.current) return;
    const isExpressive = modeRef.current === 'expressive';
    const delayMs = initial
      ? Math.round(isExpressive ? randBetween(550, 1150) : randBetween(1400, 3600))
      : Math.round(isExpressive ? randBetween(2400, 5200) : randBetween(4200, 8800));

    timerRef.current = window.setTimeout(() => {
      if (!enabledRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNextRest(false);
        return;
      }
      const catalog = modeRef.current === 'expressive' ? EXPRESSIVE_MOTIFS : SUBTLE_MOTIFS;
      const motif = pickWeighted(catalog, lastMotifRef.current);
      lastMotifRef.current = motif.id;
      const beats = motif.build(baseExprRef.current);
      runBeatsRef.current(beats, 0);
    }, delayMs);
  }, [clearTimer]);

  const runBeats = useCallback((beats: AmbientBeat[], index: number) => {
    clearTimer();
    if (!enabledRef.current) return;
    if (index >= beats.length) {
      setOverride(null);
      scheduleNextRest(false);
      return;
    }
    const beat = beats[index]!;
    setOverride({ state: beat.state, expression: beat.expression });
    timerRef.current = window.setTimeout(() => {
      runBeatsRef.current(beats, index + 1);
    }, beat.durationMs);
  }, [clearTimer, scheduleNextRest]);

  runBeatsRef.current = runBeats;

  useEffect(() => {
    if (!enabled) {
      clearTimer();
      setOverride(null);
      return;
    }
    scheduleNextRest(true);

    const onVisibilityChange = () => {
      if (!enabledRef.current) return;
      if (document.hidden) {
        clearTimer();
        setOverride(null);
      } else {
        scheduleNextRest(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearTimer();
    };
  }, [enabled, mode, clearTimer, scheduleNextRest]);

  useEffect(() => {
    if (pulse === lastPulseRef.current) return;
    lastPulseRef.current = pulse;
    if (!enabled || (typeof document !== 'undefined' && document.hidden)) return;
    const motif = pickWeighted(REACTION_MOTIFS, lastMotifRef.current);
    lastMotifRef.current = motif.id;
    runBeats(motif.build(baseExprRef.current), 0);
  }, [pulse, enabled, runBeats]);

  if (!enabled || !override) {
    return { state: baseState, expression: baseExpression };
  }
  return {
    state: override.state,
    expression: override.expression ?? baseExpression,
  };
}
