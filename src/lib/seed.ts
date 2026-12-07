import { getDb, type CardRow } from "./db";
import { getScheduler } from "./srs";
import type { VocabFile, WordExample } from "./vocab";

/** Bump when the vocabulary file or its example source changes. */
export const SEED_VERSION = "hsk30-l1l2+ex@593509c+official@4ff9e39+gloss+examples2";

export interface SeedResult {
  total: number;
  added: number;
}

/**
 * Load the bundled vocabulary into IndexedDB once. Existing cards keep their
 * FSRS state; only the text fields are refreshed when the content version moves.
 */
let seedPromise: Promise<SeedResult> | null = null;

export function ensureSeeded(): Promise<SeedResult> {
  seedPromise ??= seedOnce().catch((error) => {
    // Let a later attempt retry after a transient failure.
    seedPromise = null;
    throw error;
  });
  return seedPromise;
}

async function seedOnce(): Promise<SeedResult> {
  const db = getDb();
  const meta = await db.meta.get("seed");
  const existingCount = await db.cards.count();

  if (meta?.value === SEED_VERSION && existingCount > 0) {
    return { total: existingCount, added: 0 };
  }

  const response = await fetch("/data/hsk.json");
  if (!response.ok) {
    throw new Error(`Vocabulary data failed to load (${response.status})`);
  }

  const data = (await response.json()) as VocabFile;
  const scheduler = await getScheduler();
  const now = new Date();
  const existingRows = await db.cards.toArray();
  const existingById = new Map(existingRows.map((row) => [row.id, row]));

  const rows: CardRow[] = [];
  let added = 0;

  for (const word of data.words) {
    const examples: WordExample[] = [];
    for (const reference of word.examples) {
      const sentence = data.sentences[reference.sentenceId];
      if (!sentence) continue;
      examples.push({ ...sentence, start: reference.start, end: reference.end });
    }

    const content = {
      level: word.level,
      simplified: word.simplified,
      traditional: word.traditional,
      pinyin: word.pinyin,
      numeric: word.numeric,
      meanings: word.meanings,
      pos: word.pos,
      classifiers: word.classifiers,
      frequency: word.frequency,
      examples,
    };

    const existing = existingById.get(word.id);
    if (existing) {
      // Preserve dueMs/state/reps/lapses/fsrs; refresh only the presentation fields.
      rows.push({ ...existing, ...content });
      continue;
    }

    const card = scheduler.newCard({ now, cardId: word.id });
    rows.push({
      id: word.id,
      ...content,
      dueMs: card.dueAt.getTime(),
      state: card.state,
      reps: card.reps,
      lapses: card.lapses,
      fsrs: card,
    });
    added += 1;
  }

  if (rows.length > 0) {
    // `put` rather than `add`: React's dev-mode double effect can race two seeds,
    // and overwriting an identical fresh card is harmless.
    await db.cards.bulkPut(rows);
  }
  await db.meta.put({ key: "seed", value: SEED_VERSION });

  return { total: existingCount + added, added };
}
