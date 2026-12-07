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

const CACHE_DIR = path.join(process.cwd(), ".cache", "hsk");
const SENTENCE_CACHE = path.join(process.cwd(), ".cache", "hsk-sentences", "sentences.json");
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

function toWord(entry: SourceEntry, level: number, index: number): VocabWord | null {
  const form = entry.forms?.[0];
  const pinyin = form?.transcriptions?.pinyin?.trim();
  const meanings = (form?.meanings ?? []).map((meaning) => meaning.trim()).filter(Boolean);

  if (!entry.simplified || !pinyin || meanings.length === 0) return null;

  const traditional = form?.traditional?.trim();

  return {
    id: `hsk${level}-${String(index + 1).padStart(4, "0")}`,
    level,
    simplified: entry.simplified,
    traditional: traditional && traditional !== entry.simplified ? traditional : null,
    pinyin,
    numeric: form?.transcriptions?.numeric?.trim() ?? "",
    meanings: meanings.slice(0, 3),
    pos: entry.pos ?? [],
    classifiers: form?.classifiers ?? [],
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
function findSpan(tokens: AlignedToken[], word: string): { start: number; end: number } | null {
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

  for (const level of LEVELS) {
    const entries = await loadLevel(level);
    let kept = 0;

    entries.forEach((entry, index) => {
      const word = toWord(entry, level, index);
      if (!word) {
        skipped += 1;
        return;
      }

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
