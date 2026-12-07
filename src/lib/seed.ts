import { getDb, type CardRow } from "./db";
import { getScheduler } from "./srs";
import type { VocabFile } from "./vocab";

/** Bump when the vocabulary file or its source changes. */
export const SEED_VERSION = "hsk30-l1l2@7ac65bf";

export interface SeedResult {
  total: number;
  added: number;
}

/**
 * Load the bundled vocabulary into IndexedDB once. Existing cards keep their
 * FSRS state, so re-running after a content update only adds new words.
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
  const existing = new Set(await db.cards.toCollection().primaryKeys());

  const rows: CardRow[] = [];
  for (const word of data.words) {
    if (existing.has(word.id)) continue;

    const card = scheduler.newCard({ now, cardId: word.id });
    rows.push({
      id: word.id,
      level: word.level,
      simplified: word.simplified,
      traditional: word.traditional,
      pinyin: word.pinyin,
      numeric: word.numeric,
      meanings: word.meanings,
      pos: word.pos,
      classifiers: word.classifiers,
      frequency: word.frequency,
      dueMs: card.dueAt.getTime(),
      state: card.state,
      reps: card.reps,
      lapses: card.lapses,
      fsrs: card,
    });
  }

  if (rows.length > 0) {
    // `put` rather than `add`: React's dev-mode double effect can race two seeds,
    // and overwriting an identical fresh card is harmless.
    await db.cards.bulkPut(rows);
  }
  await db.meta.put({ key: "seed", value: SEED_VERSION });

  return { total: existingCount + rows.length, added: rows.length };
}
