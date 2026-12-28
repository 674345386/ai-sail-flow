export const comparisonStyles = {
  original: '浅色',
  compact: '紧凑工作台',
  warm: '暖白阅读',
  dark: '中性深色',
} as const;

export type ComparisonStyle = keyof typeof comparisonStyles;

// Keep old preferences available as a backup. They never affect scheme
// selection, the renderer or the previews.
export function legacyPreferenceBackup(): string | null {
  try {
    return localStorage.getItem('sail-component-library-selection-v1');
  } catch {
    return null;
  }
}
