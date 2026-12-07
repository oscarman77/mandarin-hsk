import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ExampleSentence, VocabFile, VocabWord } from "../src/lib/vocab";

const REPO = "drkameleon/complete-hsk-vocabulary";
const COMMIT = "7ac65bf1a6387d35f1ade478906172a19311c7f9";
const LICENSE = "MIT";
const BASE_URL = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/wordlists/exclusive/new`;

const SENTENCE_REPO = "no7z/hsk-sentences-audio";
const SENTENCE_COMMIT = "593509c64a8a052f9f30538ca4c4f5b3a2cef281";
const SENTENCE_LICENSE = "CC-BY-SA-4.0";
const SENTENCE_URL = `https://raw.githubusercontent.com/${SENTENCE_REPO}/${SENTENCE_COMMIT}/dist/sentences.json`;

const OFFICIAL_REPO = "ivankra/hsk30";
const OFFICIAL_COMMIT = "4ff9e3915ce87baaecd7ebe263085573a4ea3192";
const OFFICIAL_LICENSE = "MIT";
const OFFICIAL_URL = `https://raw.githubusercontent.com/${OFFICIAL_REPO}/${OFFICIAL_COMMIT}/hsk30.csv`;

const CACHE_DIR = path.join(process.cwd(), ".cache", "hsk");
const SENTENCE_CACHE = path.join(process.cwd(), ".cache", "hsk-sentences", "sentences.json");
const OFFICIAL_CACHE = path.join(CACHE_DIR, "hsk30-official.csv");
const OUTPUT = path.join(process.cwd(), "public", "data", "hsk.json");

const LEVELS = [1, 2] as const;

interface SourceForm {
  traditional?: string;
  transcriptions?: { pinyin?: string; numeric?: string };
  meanings?: string[];
  classifiers?: string[];
}

interface SourceEntry {
  simplified?: string;
  radical?: string;
  frequency?: number;
  pos?: string[];
  forms?: SourceForm[];
}

interface SourceSentence {
  id: string;
  hsk_level: number;
  chinese: string;
  traditional?: string;
  pinyin?: string;
  translation?: { en?: string };
  tokens?: { word: string }[];
}

interface AlignedToken {
  word: string;
  start: number;
  end: number;
}

/** A row from the HSK website's official list, with pinyin and part of speech. */
interface OfficialRow {
  id: string;
  level: number;
  simplified: string;
  pinyin: string;
  numeric: string;
  pos: string[];
}

interface FormSelection {
  form: SourceForm;
  official: OfficialRow | null;
}

async function loadLevel(level: number): Promise<SourceEntry[]> {
  const file = path.join(CACHE_DIR, `new-${level}.json`);

  if (!existsSync(file)) {
    console.log(`downloading level ${level}…`);
    const response = await fetch(`${BASE_URL}/${level}.json`);
    if (!response.ok) {
      throw new Error(`Download failed for level ${level}: ${response.status} ${response.statusText}`);
    }
    await writeFile(file, await response.text(), "utf8");
  }

  return JSON.parse(await readFile(file, "utf8")) as SourceEntry[];
}

async function loadSentences(): Promise<SourceSentence[]> {
  if (!existsSync(SENTENCE_CACHE)) {
    console.log("downloading example sentences…");
    const response = await fetch(SENTENCE_URL);
    if (!response.ok) {
      throw new Error(`Sentence download failed: ${response.status} ${response.statusText}`);
    }
    await mkdir(path.dirname(SENTENCE_CACHE), { recursive: true });
    await writeFile(SENTENCE_CACHE, await response.text(), "utf8");
  }

  const parsed = JSON.parse(await readFile(SENTENCE_CACHE, "utf8")) as
    | SourceSentence[]
    | { sentences: SourceSentence[] };

  return Array.isArray(parsed) ? parsed : parsed.sentences;
}

/** Minimal RFC 4180 parser; the HSK CSV quotes fields containing commas. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * The official HSK list carries one reading per row. CC-CEDICT often lists a
 * surname or an abbreviation first (比 = Bǐ "Belgium"), so match the official
 * numeric pinyin to pick the form the standard actually teaches.
 */
async function loadOfficialRows(): Promise<OfficialRow[]> {
  if (!existsSync(OFFICIAL_CACHE)) {
    console.log("downloading official HSK pinyin…");
    const response = await fetch(OFFICIAL_URL);
    if (!response.ok) {
      throw new Error(`Official list download failed: ${response.status} ${response.statusText}`);
    }
    await writeFile(OFFICIAL_CACHE, await response.text(), "utf8");
  }

  const table = parseCsv(await readFile(OFFICIAL_CACHE, "utf8"));
  if (table.length === 0) return [];

  const header = table[0];
  const column = (name: string) => header.indexOf(name);
  const idAt = column("ID");
  const pinyinAt = column("Pinyin");
  const posAt = column("POS");
  const levelAt = column("Level");
  const cedictAt = column("CEDICT");

  const rows: OfficialRow[] = [];

  for (const cells of table.slice(1)) {
    const level = Number(cells[levelAt]);
    if (level !== 1 && level !== 2) continue;

    const cedict = (cells[cedictAt] ?? "").split("/")[0];
    const match = cedict.match(/\|([^[]+)\[([^\]]+)\]/);
    if (!match) continue;

    const simplified = match[1].trim();
    const numeric = match[2].trim();
    if (!simplified || !numeric) continue;

    const id = cells[idAt]?.trim();
    const pinyin = cells[pinyinAt]?.trim() ?? "";
    const pos = (cells[posAt] ?? "")
      .split("/")
      .map((part) => part.trim())
      .filter(Boolean);

    rows.push({ id, level, simplified, pinyin, numeric, pos });
  }

  return rows;
}

function isVariantForm(form: SourceForm): boolean {
  const meanings = (form.meanings ?? []).filter(Boolean);
  if (meanings.length === 0) return true;

  return meanings.every((meaning) =>
    /variant of|abbr\. for|surname|archaic|old variant|euphemistic|used in/i.test(meaning),
  );
}

/**
 * CC-CEDICT often puts the historical or literary sense first and the HSK
 * function-word sense later (别: "to leave" before "don't"). When the official
 * part of speech is adverbial, surface the adverbial gloss first.
 */
const ADVERB_MEANING_HINT =
  /\b(do not|don't|must not|not|very|only|also|then|again|still|already|too|just|at once|right away|more|most|perhaps|maybe|certainly|of course)\b/i;

/** If the first gloss already reads like an adverb, leave the order alone. */
const ADVERB_GLOSS =
  /\b(all|both|also|too|still|again|only|very|most|more|just|then|already|once|immediately|together|perhaps|maybe|certainly|of course)\b/i;

function prioritiseMeanings(meanings: string[], pos: string[]): string[] {
  if (meanings.length <= 1) return meanings;

  const isAdverb = pos.some((part) => /^(adv|d)$/i.test(part));
  if (!isAdverb) return meanings;
  if (ADVERB_GLOSS.test(meanings[0])) return meanings;

  const index = meanings.findIndex((meaning) => ADVERB_MEANING_HINT.test(meaning));
  if (index <= 0) return meanings;

  return [meanings[index], ...meanings.slice(0, index), ...meanings.slice(index + 1)];
}

/** CC-CEDICT's punctuation is not always learner-friendly. */
const GLOSS_OVERRIDES: Record<string, string> = {
  "don't ...!": "don't (before a verb)",
};

function chooseForm(entry: SourceEntry, officialRows: OfficialRow[]): FormSelection | null {
  const forms = (entry.forms ?? []).filter(
    (form) => form.transcriptions?.pinyin && (form.meanings?.length ?? 0) > 0,
  );
  if (forms.length === 0) return null;

  for (const official of officialRows) {
    const matches = forms.filter(
      (form) => (form.transcriptions?.numeric ?? "").trim() === official.numeric,
    );
    if (matches.length === 0) continue;

    const clean = matches.filter((form) => !isVariantForm(form));
    const pool = clean.length > 0 ? clean : matches;
    const form = [...pool].sort(
      (a, b) => (b.meanings?.length ?? 0) - (a.meanings?.length ?? 0),
    )[0];

    return { form, official };
  }

  // No official row (rare): prefer a common lowercase reading over a surname,
  // then a form with real definitions over a "variant of" stub.
  const lower = forms.filter((form) => /^[a-z]/.test(form.transcriptions?.pinyin ?? ""));
  const pool = lower.length > 0 ? lower : forms;
  const clean = pool.filter((form) => !isVariantForm(form));
  const candidates = clean.length > 0 ? clean : pool;
  const form = [...candidates].sort(
    (a, b) => (b.meanings?.length ?? 0) - (a.meanings?.length ?? 0),
  )[0];

  return { form, official: null };
}

function toWord(
  entry: SourceEntry,
  level: number,
  index: number,
  officialRows: OfficialRow[],
): VocabWord | null {
  const selection = chooseForm(entry, officialRows);
  if (!selection) return null;

  const { form, official } = selection;
  const pinyin = form.transcriptions?.pinyin?.trim();
  const meanings = (form.meanings ?? []).map((meaning) => meaning.trim()).filter(Boolean);

  if (!entry.simplified || !pinyin || meanings.length === 0) return null;

  const traditional = form.traditional?.trim();
  const pos = official && official.pos.length > 0 ? official.pos : (entry.pos ?? []);
  const orderedMeanings = prioritiseMeanings(meanings, pos);

  return {
    id: `hsk${level}-${String(index + 1).padStart(4, "0")}`,
    level,
    simplified: entry.simplified,
    traditional: traditional && traditional !== entry.simplified ? traditional : null,
    pinyin,
    numeric: form.transcriptions?.numeric?.trim() ?? "",
    meanings: orderedMeanings
      .map((meaning) => GLOSS_OVERRIDES[meaning] ?? meaning)
      .slice(0, 3),
    pos,
    classifiers: form.classifiers ?? [],
    frequency: entry.frequency ?? null,
    examples: [],
  };
}

/**
 * Map token words onto character offsets in the sentence. Tokens are in reading
 * order, so searching forward from the cursor skips punctuation naturally.
 */
function alignTokens(sentence: SourceSentence): AlignedToken[] {
  let cursor = 0;
  const aligned: AlignedToken[] = [];

  for (const token of sentence.tokens ?? []) {
    const start = sentence.chinese.indexOf(token.word, cursor);
    if (start === -1) continue;

    aligned.push({ word: token.word, start, end: start + token.word.length });
    cursor = start + token.word.length;
  }

  return aligned;
}

/**
 * Find the exact span where a word appears as one token, a short run of tokens
 * (e.g. 不 + 客气), or a reduplicated token (爸 → 爸爸). Substring matching is
 * deliberately not used: it produces false hits like 子 inside 桌子.
 */
function findSpan(
  tokens: AlignedToken[],
  word: string,
): { start: number; end: number } | null {
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index].word === word + word) {
      return { start: tokens[index].start, end: tokens[index].end };
    }

    let text = "";
    for (let end = index; end < tokens.length && end < index + 4; end++) {
      text += tokens[end].word;
      if (text === word) return { start: tokens[index].start, end: tokens[end].end };
      if (text.length >= word.length) break;
    }
  }

  return null;
}

/**
 * Hand-picked examples for words the token matcher cannot reach without
 * crossing a token boundary or teaching a different sense. The span is the
 * first occurrence of the word and is validated while building.
 */
const EXAMPLE_OVERRIDES: Record<string, string[]> = {
  差: ["hsk1-0281", "hsk2-0348"],
  家人: ["hsk1-0028"],
  想到: ["hsk2-0398"],
  坐下: ["hsk1-0073"],
  国: ["hsk1-0234"],
  后: ["hsk1-0052"],
  回: ["hsk1-0052"],
  起: ["hsk1-0081"],
  外: ["hsk1-0102"],
  右: ["hsk1-0198"],
  正: ["hsk1-0060"],
  左: ["hsk1-0198"],
  头: ["hsk2-0104"],
  子: ["hsk1-0098"],
  中: ["hsk1-0108"],
  通: ["hsk2-0391"],
};

function toExample(sentence: SourceSentence): ExampleSentence {
  const traditional = sentence.traditional?.trim();
  return {
    id: sentence.id,
    chinese: sentence.chinese,
    traditional: traditional && traditional !== sentence.chinese ? traditional : null,
    pinyin: sentence.pinyin ?? "",
    english: sentence.translation?.en ?? "",
  };
}

async function main() {
  await mkdir(CACHE_DIR, { recursive: true });
  await mkdir(path.dirname(OUTPUT), { recursive: true });

  const words: VocabWord[] = [];
  const counts: Record<string, number> = {};
  const seen = new Set<string>();
  let skipped = 0;
  let duplicates = 0;
  let officialMatched = 0;

  const officialRows = await loadOfficialRows();
  const officialByLevel = new Map<string, OfficialRow[]>();
  const officialByWord = new Map<string, OfficialRow[]>();
  const pushRow = (map: Map<string, OfficialRow[]>, key: string, row: OfficialRow) => {
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  };

  for (const row of officialRows) {
    pushRow(officialByLevel, `${row.level}|${row.simplified}`, row);
    pushRow(officialByWord, row.simplified, row);
  }
  for (const list of [...officialByLevel.values(), ...officialByWord.values()]) {
    list.sort((a, b) => a.id.localeCompare(b.id));
  }

  for (const level of LEVELS) {
    const entries = await loadLevel(level);
    let kept = 0;

    entries.forEach((entry, index) => {
      const officialForWord =
        officialByLevel.get(`${level}|${entry.simplified}`) ??
        officialByWord.get(entry.simplified ?? "") ??
        [];

      const word = toWord(entry, level, index, officialForWord);
      if (!word) {
        skipped += 1;
        return;
      }
      if (officialForWord.length > 0) officialMatched += 1;

      const key = `${word.simplified}|${word.numeric}`;
      if (seen.has(key)) {
        duplicates += 1;
        return;
      }
      seen.add(key);

      words.push(word);
      kept += 1;
    });

    counts[String(level)] = kept;
    console.log(`level ${level}: ${entries.length} source entries → ${kept} words`);
  }

  counts.total = words.length;

  console.log(
    `official pinyin matched: ${officialMatched}/${words.length} (${((officialMatched / words.length) * 100).toFixed(1)}%)`,
  );

  if (counts["1"] < 400 || counts["2"] < 400) {
    throw new Error(`Unexpected word counts: ${JSON.stringify(counts)}`);
  }

  const ids = new Set(words.map((word) => word.id));
  if (ids.size !== words.length) throw new Error("Duplicate ids generated");

  const allSentences = await loadSentences();
  const prepared = allSentences
    .filter((sentence) => sentence.hsk_level === 1 || sentence.hsk_level === 2)
    .filter((sentence) => sentence.chinese && sentence.pinyin && sentence.translation?.en)
    .map((sentence) => ({ sentence, tokens: alignTokens(sentence) }));

  const sentenceTable: Record<string, ExampleSentence> = {};
  let covered = 0;

  for (const word of words) {
    const candidates: { start: number; end: number; sentence: SourceSentence }[] = [];

    for (const item of prepared) {
      const span = findSpan(item.tokens, word.simplified);
      if (span) candidates.push({ ...span, sentence: item.sentence });
    }

    const rank = (sentence: SourceSentence) =>
      sentence.hsk_level === word.level ? 0 : sentence.hsk_level < word.level ? 1 : 2;

    candidates.sort(
      (a, b) =>
        rank(a.sentence) - rank(b.sentence) ||
        a.sentence.chinese.length - b.sentence.chinese.length ||
        a.sentence.id.localeCompare(b.sentence.id),
    );

    const picked: typeof candidates = [];
    const seenText = new Set<string>();
    for (const candidate of candidates) {
      if (seenText.has(candidate.sentence.chinese)) continue;
      seenText.add(candidate.sentence.chinese);
      picked.push(candidate);
      if (picked.length === 2) break;
    }

    if (picked.length === 0) {
      for (const sentenceId of EXAMPLE_OVERRIDES[word.simplified] ?? []) {
        const sentence = prepared.find((item) => item.sentence.id === sentenceId)?.sentence;
        if (!sentence) throw new Error(`Override sentence ${sentenceId} not found`);
        const start = sentence.chinese.indexOf(word.simplified);
        if (start === -1) {
          throw new Error(`Override sentence ${sentenceId} does not contain ${word.simplified}`);
        }
        picked.push({ start, end: start + word.simplified.length, sentence });
      }
    }

    if (picked.length > 0) covered += 1;

    word.examples = picked.map(({ sentence, start, end }) => {
      sentenceTable[sentence.id] ??= toExample(sentence);
      return { sentenceId: sentence.id, start, end };
    });
  }

  const coverage = covered / words.length;
  console.log(
    `examples: ${covered}/${words.length} words (${(coverage * 100).toFixed(1)}%), ` +
      `${Object.keys(sentenceTable).length} unique sentences`,
  );
  if (coverage < 0.95) {
    throw new Error(`Example coverage too low: ${(coverage * 100).toFixed(1)}%`);
  }

  const file: VocabFile = {
    version: "hsk30-2021",
    source: {
      repo: REPO,
      commit: COMMIT,
      license: LICENSE,
      url: `https://github.com/${REPO}`,
    },
    sentenceSource: {
      repo: SENTENCE_REPO,
      commit: SENTENCE_COMMIT,
      license: SENTENCE_LICENSE,
      url: `https://github.com/${SENTENCE_REPO}`,
    },
    officialSource: {
      repo: OFFICIAL_REPO,
      commit: OFFICIAL_COMMIT,
      license: OFFICIAL_LICENSE,
      url: `https://github.com/${OFFICIAL_REPO}`,
    },
    counts,
    words,
    sentences: sentenceTable,
  };

  await writeFile(OUTPUT, JSON.stringify(file), "utf8");
  console.log(
    `wrote ${words.length} words (${skipped} skipped, ${duplicates} duplicates) to ${path.relative(process.cwd(), OUTPUT)}`,
  );
}

await main();
