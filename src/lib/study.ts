import { getDb, type CardRow } from "./db";
import { getScheduler, type Grade } from "./srs";

export const BATCH_SIZE = 20;

export type LevelFilter = "all" | number;

export interface StudyStats {
  total: number;
  due: number;
  started: number;
  reviews: number;
}

export interface TestQuestion {
  id: string;
  simplified: string;
  pinyin: string;
  correct: string;
  options: string[];
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

export async function getStudyStats(level: LevelFilter = "all"): Promise<StudyStats> {
  const db = getDb();
  const now = Date.now();

  const [total, due, started, reviews] = await Promise.all([
    level === "all"
      ? db.cards.count()
      : db.cards.where("level").equals(level).count(),
    level === "all"
      ? db.cards.where("dueMs").belowOrEqual(now).count()
      : db.cards.where("[level+dueMs]").between([level, 0], [level, now]).count(),
    level === "all"
      ? db.cards.where("state").above(0).count()
      : db.cards.where("level").equals(level).and((card) => card.state > 0).count(),
    db.reviews.count(),
  ]);

  return { total, due, started, reviews };
}

export async function getDueCards(
  level: LevelFilter = "all",
  limit = BATCH_SIZE,
  shuffle = false,
): Promise<CardRow[]> {
  const db = getDb();
  const now = Date.now();
  const poolSize = shuffle ? Math.min(limit * 10, 300) : limit;

  const cards =
    level === "all"
      ? await db.cards.where("dueMs").belowOrEqual(now).limit(poolSize).toArray()
      : await db.cards
          .where("[level+dueMs]")
          .between([level, 0], [level, now])
          .limit(poolSize)
          .toArray();

  return shuffle ? shuffleArray(cards).slice(0, limit) : cards;
}

/** When nothing is due, pull the cards that are closest to their due date. */
export async function getAheadCards(
  level: LevelFilter = "all",
  limit = BATCH_SIZE,
): Promise<CardRow[]> {
  const db = getDb();

  return level === "all"
    ? db.cards.orderBy("dueMs").limit(limit).toArray()
    : db.cards
        .where("[level+dueMs]")
        .between([level, 0], [level, Number.MAX_SAFE_INTEGER])
        .limit(limit)
        .toArray();
}

/** A quiz drawn from every card in the level, not just the due queue. */
export async function getTestQuestions(
  level: LevelFilter = "all",
  count = 20,
): Promise<TestQuestion[]> {
  const db = getDb();
  const cards =
    level === "all"
      ? await db.cards.toArray()
      : await db.cards.where("level").equals(level).toArray();

  if (cards.length === 0) return [];

  const picked = shuffleArray(cards).slice(0, Math.min(count, cards.length));
  const meanings = [
    ...new Set(
      cards
        .map((card) => card.meanings[0])
        .filter((meaning): meaning is string => Boolean(meaning)),
    ),
  ];

  const questions: TestQuestion[] = [];

  for (const card of picked) {
    const correct = card.meanings[0];
    if (!correct) continue;

    const distractors = shuffleArray(meanings.filter((meaning) => meaning !== correct)).slice(
      0,
      3,
    );

    questions.push({
      id: card.id,
      simplified: card.simplified,
      pinyin: card.pinyin,
      correct,
      options: shuffleArray([correct, ...distractors]),
    });
  }

  return questions;
}

export function formatInterval(from: Date, to: Date): string {
  const minutes = Math.round((to.getTime() - from.getTime()) / 60_000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d`;

  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo`;

  return `${(days / 365).toFixed(1)}y`;
}

/** Interval labels for the four rating buttons, keyed by grade. */
export async function getRatingPreviews(card: CardRow): Promise<Record<number, string>> {
  const scheduler = await getScheduler();
  const now = new Date();
  const previews: Record<number, string> = {};

  for (const item of scheduler.preview({ card: card.fsrs, now })) {
    previews[item.grade] = formatInterval(now, item.card.dueAt);
  }

  return previews;
}

/** Schedule the card, persist the new state and append a review log entry. */
export async function applyRating(card: CardRow, grade: Grade): Promise<void> {
  const scheduler = await getScheduler();
  const db = getDb();
  const now = new Date();
  const { card: next } = scheduler.review({ card: card.fsrs, grade, now });

  await db.transaction("rw", db.cards, db.reviews, async () => {
    await db.cards.update(card.id, {
      fsrs: next,
      dueMs: next.dueAt.getTime(),
      state: next.state,
      reps: next.reps,
      lapses: next.lapses,
    });
    await db.reviews.add({
      cardId: card.id,
      rating: grade,
      reviewedAt: now.getTime(),
      dueMs: next.dueAt.getTime(),
    });
  });
}
