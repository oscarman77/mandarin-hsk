import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { VocabFile, VocabWord } from "../src/lib/vocab";

const REPO = "drkameleon/complete-hsk-vocabulary";
const COMMIT = "7ac65bf1a6387d35f1ade478906172a19311c7f9";
const LICENSE = "MIT";
const BASE_URL = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/wordlists/exclusive/new`;

const CACHE_DIR = path.join(process.cwd(), ".cache", "hsk");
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

  const file: VocabFile = {
    version: "hsk30-2021",
    source: {
      repo: REPO,
      commit: COMMIT,
      license: LICENSE,
      url: `https://github.com/${REPO}`,
    },
    counts,
    words,
  };

  await writeFile(OUTPUT, JSON.stringify(file), "utf8");
  console.log(
    `wrote ${words.length} words (${skipped} skipped, ${duplicates} duplicates) to ${path.relative(process.cwd(), OUTPUT)}`,
  );
}

await main();
