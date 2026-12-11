import Dexie, { type EntityTable } from "dexie";

import type { SchedulerCard } from "./srs";
import type { WordExample } from "./vocab";

/** A vocabulary word plus its FSRS state. `id` is the word id from the content file. */
export interface CardRow {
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
  examples: WordExample[];
  /** Duplicated from `fsrs.dueAt` so Dexie can index it. */
  dueMs: number;
  state: number;
  reps: number;
  lapses: number;
  fsrs: SchedulerCard;
}

export interface ReviewRow {
  id?: number;
  cardId: string;
  rating: number;
  reviewedAt: number;
  dueMs: number;
}

export interface MetaRow {
  key: string;
  value: string;
}

class AppDatabase extends Dexie {
  cards!: EntityTable<CardRow, "id">;
  reviews!: EntityTable<ReviewRow, "id">;
  meta!: EntityTable<MetaRow, "key">;

  constructor() {
    super("mandarin-hsk");
    this.version(1).stores({
      cards: "id, level, dueMs, state",
      reviews: "++id, cardId, reviewedAt",
      meta: "key",
    });
    this.version(2).stores({
      cards: "id, level, dueMs, state, [level+dueMs]",
    });
  }
}

let database: AppDatabase | null = null;

/** Lazily construct so importing this module during SSR touches no browser APIs. */
export function getDb(): AppDatabase {
  database ??= new AppDatabase();
  return database;
}
