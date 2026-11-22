import { z } from 'zod';
import type { ComparisonType } from './catalogs';

export const comparisonStorageKey = 'sail-component-library-selection-v1';

const selectionSchema = z.object({
  version: z.literal(1),
  selections: z.record(z.string(), z.string()),
});

export type ComparisonSelection = z.infer<typeof selectionSchema>;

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
    return { version: 1, selections };
  } catch {
    return null;
  }
}
