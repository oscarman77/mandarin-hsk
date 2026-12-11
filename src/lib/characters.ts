export interface CharacterReading {
  numeric: string;
  pinyin: string;
  meaning: string;
}

export interface CharacterEntry {
  char: string;
  traditional: string | null;
  level: number;
  frequency: number;
  readings: CharacterReading[];
}

export interface CharacterFile {
  version: string;
  source: {
    repo: string;
    commit: string;
    license: string;
    url: string;
  };
  dictionary: {
    name: string;
    license: string;
    url: string;
  };
  counts: Record<string, number>;
  characters: CharacterEntry[];
}
