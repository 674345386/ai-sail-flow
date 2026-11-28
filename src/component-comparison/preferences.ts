import { z } from 'zod';
import type { ComparisonType } from './catalogs';

export const comparisonStorageKey = 'sail-component-library-selection-v1';
export const comparisonChangeEvent = 'sail-component-library-selection-change';

export const comparisonStyles = {
  original: '原库样式',
  compact: '紧凑工作台',
  warm: '暖白阅读',
  dark: '中性深色',
} as const;

export type ComparisonStyle = keyof typeof comparisonStyles;
export type ComparisonSelection = {
  version: 1;
  defaultCatalog?: string;
  selections: Record<string, string>;
  styles?: Record<string, ComparisonStyle>;
};

export type EffectiveCatalogResolution = {
  catalogId: string;
  source: 'override' | 'default' | 'unset';
};

export function isComparisonStyle(value: string): value is ComparisonStyle {
  return Object.hasOwn(comparisonStyles, value);
}

const selectionSchema = z.object({
  version: z.literal(1),
  defaultCatalog: z.string().optional(),
  selections: z.record(z.string(), z.string()),
  styles: z.record(z.string(), z.unknown()).optional(),
});

export function resolveEffectiveCatalog(
  selection: ComparisonSelection,
  type: ComparisonType,
): EffectiveCatalogResolution {
  const override = selection.selections[type.id];
  if (override && Object.hasOwn(type.variants, override)) {
    return { catalogId: override, source: 'override' };
  }
  const fallback = selection.defaultCatalog;
  if (fallback && Object.hasOwn(type.variants, fallback)) {
    return { catalogId: fallback, source: 'default' };
  }
  return { catalogId: '', source: 'unset' };
}

export function decodeComparisonSelection(json: string | null, types: readonly ComparisonType[]): ComparisonSelection | null {
  if (!json) return null;
  try {
    const decoded = selectionSchema.safeParse(JSON.parse(json));
    if (!decoded.success) return null;
    const byId = new Map(types.map(type => [type.id, type]));
    const knownCatalogs = new Set(types.flatMap(type => Object.keys(type.variants)));
    const defaultCatalog = decoded.data.defaultCatalog && knownCatalogs.has(decoded.data.defaultCatalog)
      ? decoded.data.defaultCatalog
      : undefined;
    const selections = Object.fromEntries(Object.entries(decoded.data.selections).filter(([typeId, catalogId]) => {
      const type = byId.get(typeId);
      return type && Object.hasOwn(type.variants, catalogId);
    }));
    const styles = Object.fromEntries(Object.entries(decoded.data.styles ?? {}).flatMap(([typeId, style]) =>
      byId.has(typeId) && typeof style === 'string' && isComparisonStyle(style) && style !== 'original'
        ? [[typeId, style] as const]
        : [],
    ));
    return {
      version: 1,
      ...(defaultCatalog ? { defaultCatalog } : {}),
      selections,
      ...(Object.keys(styles).length ? { styles } : {}),
    };
  } catch {
    return null;
  }
}

export function notifyComparisonSelectionChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(comparisonChangeEvent));
  }
}
