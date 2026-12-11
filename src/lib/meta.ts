export interface AppMeta {
  wordCount: number;
  characterCount: number;
  sentenceCount: number;
  levels: number[];
}

/** The bundle's level span, e.g. "1–6". */
export function levelRange(levels: number[]): string {
  if (levels.length === 0) return "";
  return `${Math.min(...levels)}–${Math.max(...levels)}`;
}
