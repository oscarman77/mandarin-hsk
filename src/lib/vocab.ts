/** A single HSK 3.0 vocabulary entry, trimmed to what the app uses. */
export interface VocabWord {
  id: string;
  level: number;
  simplified: string;
  traditional: string | null;
  pinyin: string;
  numeric: string;
  meanings: string[];
  pos: string[];
  classifiers: string[];
  frequency: number | null;
}

export interface VocabFile {
  version: string;
  source: {
    repo: string;
    commit: string;
    license: string;
    url: string;
  };
  counts: Record<string, number>;
  words: VocabWord[];
}
