import { z } from 'zod';
import type { ComparisonType } from './catalogs';

export const comparisonStorageKey = 'sail-component-library-selection-v1';

export const comparisonStyles = {
  original: '原库样式',
  compact: '紧凑工作台',
  warm: '暖白阅读',
  dark: '中性深色',
} as const;

export type ComparisonStyle = keyof typeof comparisonStyles;
export type ComparisonSelection = {
  version: 1;
  selections: Record<string, string>;
  styles?: Record<string, ComparisonStyle>;
};

export function isComparisonStyle(value: string): value is ComparisonStyle {
  return Object.hasOwn(comparisonStyles, value);
}

const selectionSchema = z.object({
  version: z.literal(1),
  selections: z.record(z.string(), z.string()),
  styles: z.record(z.string(), z.unknown()).optional(),
});

export function decodeComparisonSelection(json: string | null, types: readonly ComparisonType[]): ComparisonSelection | null {
  if (!json) return null;
  try {
    const decoded = selectionSchema.safeParse(JSON.parse(json));
    if (!decoded.success) return null;
    const byId = new Map(types.map(type => [type.id, type]));
    const selections = Object.fromEntries(Object.entries(decoded.data.selections).filter(([typeId, catalogId]) => {
      const type = byId.get(typeId);
      return type && Object.hasOwn(type.variants, catalogId);
    }));
    const styles = Object.fromEntries(Object.entries(decoded.data.styles ?? {}).flatMap(([typeId, style]) =>
      byId.has(typeId) && typeof style === 'string' && isComparisonStyle(style) && style !== 'original'
        ? [[typeId, style] as const]
        : [],
    ));
    return { version: 1, selections, ...(Object.keys(styles).length ? { styles } : {}) };
  } catch {
    return null;
  }
}
