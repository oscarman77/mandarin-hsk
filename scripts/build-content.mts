import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";

import type { CharacterEntry, CharacterFile } from "../src/lib/characters";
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
const CHARS_CACHE = path.join(CACHE_DIR, "hsk30-chars.csv");
const CEDICT_CACHE = path.join(process.cwd(), ".cache", "cedict_1_0_ts_utf-8_mdbg.txt.gz");
const OUTPUT = path.join(process.cwd(), "public", "data", "hsk.json");
const CHARACTERS_OUTPUT = path.join(process.cwd(), "src", "content", "characters.json");
const META_OUTPUT = path.join(process.cwd(), "src", "content", "meta.json");

const CHARS_URL = `https://raw.githubusercontent.com/${OFFICIAL_REPO}/${OFFICIAL_COMMIT}/hsk30-chars.csv`;
const CEDICT_URL = "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz";

const LEVELS = [1, 2, 3, 4, 5, 6] as const;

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
    if (!Number.isInteger(level) || level < 1 || level > 6) continue;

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

interface CharRow {
  char: string;
  level: number;
  traditional: string;
  frequency: number;
}

interface CedictEntry {
  traditional: string;
  simplified: string;
  numeric: string;
  defs: string[];
}

async function loadCharRows(): Promise<CharRow[]> {
  if (!existsSync(CHARS_CACHE)) {
    console.log("downloading character list…");
    const response = await fetch(CHARS_URL);
    if (!response.ok) {
      throw new Error(`Character list download failed: ${response.status} ${response.statusText}`);
    }
    await writeFile(CHARS_CACHE, await response.text(), "utf8");
  }

  const table = parseCsv(await readFile(CHARS_CACHE, "utf8"));
  if (table.length === 0) return [];

  const header = table[0];
  const column = (name: string) => header.indexOf(name);
  const charAt = column("Hanzi");
  const levelAt = column("Level");
  const traditionalAt = column("Traditional");
  const frequencyAt = column("Freq");

  const rows: CharRow[] = [];
  for (const cells of table.slice(1)) {
    const level = Number(cells[levelAt]);
    if (!Number.isInteger(level) || level < 1 || level > 6) continue;

    const char = (cells[charAt] ?? "").trim();
    if (!char) continue;

    const traditional = (cells[traditionalAt] ?? "").split("/")[0].trim() || char;
    rows.push({
      char,
      level,
      traditional,
      frequency: Number(cells[frequencyAt]) || 0,
    });
  }

  return rows;
}

async function loadCedict(): Promise<Map<string, CedictEntry[]>> {
  if (!existsSync(CEDICT_CACHE)) {
    console.log("downloading CC-CEDICT…");
    const response = await fetch(CEDICT_URL);
    if (!response.ok) {
      throw new Error(`CC-CEDICT download failed: ${response.status} ${response.statusText}`);
    }
    await writeFile(CEDICT_CACHE, Buffer.from(await response.arrayBuffer()));
  }

  const text = gunzipSync(await readFile(CEDICT_CACHE)).toString("utf8");
  const map = new Map<string, CedictEntry[]>();

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const match = line.match(/^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/$/);
    if (!match) continue;

    const [, traditional, simplified, numeric, body] = match;
    if ([...simplified].length !== 1) continue;

    const defs = body.split("/").map((def) => def.trim()).filter(Boolean);
    if (defs.length === 0) continue;

    const list = map.get(simplified) ?? [];
    list.push({ traditional, simplified, numeric, defs });
    map.set(simplified, list);
  }

  return map;
}

const TONE_MARKS: Record<string, string[]> = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

function numericToPinyin(numeric: string): string {
  const raw = numeric.trim().replace(/u:/g, "ü").replace(/v/g, "ü");
  const match = raw.match(/^([A-Za-zü]+)([1-5])$/);
  if (!match) return raw;

  const letters = match[1];
  const tone = Number(match[2]);
  if (tone === 5) return letters;

  const lower = letters.toLowerCase();
  let index = -1;

  if (lower.includes("a")) index = lower.indexOf("a");
  else if (lower.includes("o")) index = lower.indexOf("o");
  else if (lower.includes("e")) index = lower.indexOf("e");
  else if (lower.includes("iu")) index = lower.indexOf("iu") + 1;
  else if (lower.includes("ui")) index = lower.indexOf("ui") + 1;
  else {
    for (const vowel of ["ü", "i", "u"]) {
      const at = lower.lastIndexOf(vowel);
      if (at > index) index = at;
    }
  }

  if (index < 0) return letters;
  const marks = TONE_MARKS[lower[index]];
  if (!marks) return letters;

  return letters.slice(0, index) + marks[tone - 1] + letters.slice(index + 1);
}

const CHARACTER_NOISE =
  /^(surname|variant of|archaic|old variant|used in|place name|abbr\. for|see also|euphemistic|vulgar|derog|\(archaic\)|\(dialect\))/i;

function scoreCedictEntry(
  entry: CedictEntry,
  usage: Map<string, number> | undefined,
): number {
  if (entry.defs.length === 0) return -1;
  if (entry.numeric === "r5") return -1;
  if (entry.defs.every((def) => CHARACTER_NOISE.test(def))) return -1;
  if (/^[A-Z]/.test(entry.numeric)) return -1;

  let score = (usage?.get(entry.numeric) ?? 0) * 10 + Math.min(entry.defs.length, 5);
  if (entry.defs.some((def) => def.startsWith("(bound form)"))) score -= 1;
  return score;
}

const SKIP_DEFINITION =
  /^\((?:slang|vulgar|derog|math|comput|internet|Tw|Taiwan)\b/i;

function shortenGloss(value: string): string {
  if (value.length <= 48) return value;

  let cut = -1;
  for (const separator of ["; ", ", ", ": ", " or ", " ("]) {
    cut = Math.max(cut, value.lastIndexOf(separator, 46));
  }

  if (cut > 10) return value.slice(0, cut).trim();
  return `${value.slice(0, 46).trimEnd()}…`;
}

function cleanCharacterMeaning(defs: string[]): string {
  const parts: string[] = [];

  for (const raw of defs) {
    if (parts.length >= 2) break;
    if (parts.length > 0 && SKIP_DEFINITION.test(raw)) continue;

    const value = raw
      .replace(/^\((?:bound form|literary|coll\.|dialect|archaic)\)\s*/i, "")
      .replace(/\[[^\]]*\]/g, "")
      .replace(/"/g, "");
    const clauses = value
      .split(";")
      .map((clause) =>
        clause
          .replace(/\s*\((?:Taiwan pr\.|Tw|math\.|slang|vulgar)[^)]*\)/gi, "")
          .trim(),
      )
      .filter(Boolean);

    for (const clause of clauses) {
      if (parts.length > 0 && clause.startsWith("(")) continue;
      const gloss = shortenGloss(clause);
      if (!gloss) continue;
      parts.push(gloss);
      if (parts.length === 2) break;
    }

    // A complete parenthetical like "(completed action marker)" is enough.
    if (parts.length === 1 && /^\(.*\)$/.test(parts[0])) break;
  }

  return parts.join("; ");
}

async function buildCharacters(words: VocabWord[]): Promise<CharacterFile> {
  const rows = await loadCharRows();
  const cedict = await loadCedict();

  const usage = new Map<string, Map<string, number>>();
  const addUsage = (char: string, syllable: string) => {
    let syllables = usage.get(char);
    if (!syllables) {
      syllables = new Map();
      usage.set(char, syllables);
    }
    syllables.set(syllable, (syllables.get(syllable) ?? 0) + 1);
  };

  for (const word of words) {
    const syllables = word.numeric.split(/\s+/).filter(Boolean);
    const chars = [...word.simplified];

    if (syllables.length === chars.length) {
      chars.forEach((char, index) => addUsage(char, syllables[index]));
    } else {
      chars.forEach((char) => syllables.forEach((syllable) => addUsage(char, syllable)));
    }
  }

  const characters: CharacterEntry[] = [];
  const counts: Record<string, number> = {};
  const missing: string[] = [];

  for (const row of rows) {
    let candidates = (cedict.get(row.char) ?? [])
      .map((entry) => ({ entry, score: scoreCedictEntry(entry, usage.get(row.char)) }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score || a.entry.numeric.localeCompare(b.entry.numeric));

    // Some characters only have a "surname", "place name" or "used in" entry.
    // For a reference list it is better to show that than to omit the character.
    if (candidates.length === 0) {
      candidates = (cedict.get(row.char) ?? [])
        .filter((entry) => entry.defs.length > 0 && entry.numeric !== "r5")
        .map((entry) => ({ entry, score: 0 }))
        .sort((a, b) => a.entry.numeric.localeCompare(b.entry.numeric));
    }

    const readings: CharacterEntry["readings"] = [];
    const seen = new Set<string>();

    for (const { entry } of candidates) {
      if (seen.has(entry.numeric)) continue;
      seen.add(entry.numeric);

      const meaning = cleanCharacterMeaning(entry.defs);
      if (!meaning) continue;

      readings.push({
        numeric: entry.numeric,
        pinyin: numericToPinyin(entry.numeric),
        meaning,
      });
      if (readings.length === 3) break;
    }

    if (readings.length === 0) {
      missing.push(row.char);
      continue;
    }

    characters.push({
      char: row.char,
      traditional: row.traditional !== row.char ? row.traditional : null,
      level: row.level,
      frequency: row.frequency,
      readings,
    });
    counts[String(row.level)] = (counts[String(row.level)] ?? 0) + 1;
  }

  if (missing.length > 0) {
    console.warn(`characters without readings: ${missing.join(" ")}`);
  }
  if (characters.length < 1700) {
    throw new Error(`Character coverage too low: ${characters.length}/${rows.length}`);
  }

  const file: CharacterFile = {
    version: "hsk30-chars-2021",
    source: {
      repo: OFFICIAL_REPO,
      commit: OFFICIAL_COMMIT,
      license: OFFICIAL_LICENSE,
      url: `https://github.com/${OFFICIAL_REPO}`,
    },
    dictionary: {
      name: "CC-CEDICT",
      license: "CC BY-SA 4.0",
      url: "https://www.mdbg.net/chinese/dictionary?page=cc-cedict",
    },
    counts,
    characters,
  };

  await mkdir(path.dirname(CHARACTERS_OUTPUT), { recursive: true });
  await writeFile(CHARACTERS_OUTPUT, JSON.stringify(file), "utf8");
  console.log(
    `characters: ${characters.length} (${LEVELS.map(
      (level) => `L${level} ${counts[String(level)] ?? 0}`,
    ).join(", ")})`,
  );

  return file;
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

  if (LEVELS.some((level) => (counts[String(level)] ?? 0) < 400)) {
    throw new Error(`Unexpected word counts: ${JSON.stringify(counts)}`);
  }

  const ids = new Set(words.map((word) => word.id));
  if (ids.size !== words.length) throw new Error("Duplicate ids generated");

  const allSentences = await loadSentences();
  const prepared = allSentences
    .filter((sentence) => sentence.hsk_level >= 1 && sentence.hsk_level <= 6)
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

  const characterFile = await buildCharacters(words);

  await writeFile(
    META_OUTPUT,
    JSON.stringify({
      wordCount: words.length,
      characterCount: characterFile.characters.length,
      sentenceCount: Object.keys(sentenceTable).length,
      levels: LEVELS,
    }),
    "utf8",
  );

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
