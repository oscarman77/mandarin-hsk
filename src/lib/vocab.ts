/** One example sentence, shared by every word that appears in it. */
export interface ExampleSentence {
  id: string;
  chinese: string;
  traditional: string | null;
  pinyin: string;
  english: string;
}

/** A link from a word to the exact character span it occupies in an example. */
export interface WordExampleRef {
  sentenceId: string;
  start: number;
  end: number;
}

/** An example sentence resolved for one word, ready to render with a highlight. */
export interface WordExample extends ExampleSentence {
  start: number;
  end: number;
}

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
  examples: WordExampleRef[];
}

export interface VocabFile {
  version: string;
  source: {
    repo: string;
    commit: string;
    license: string;
    url: string;
  };
  sentenceSource: {
    repo: string;
    commit: string;
    license: string;
    url: string;
  };
  officialSource: {
    repo: string;
    commit: string;
    license: string;
    url: string;
  };
  counts: Record<string, number>;
  words: VocabWord[];
  sentences: Record<string, ExampleSentence>;
}
