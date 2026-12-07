import { getDb, type CardRow } from "./db";
import { getScheduler, type Grade } from "./srs";

export const BATCH_SIZE = 20;

export interface StudyStats {
  total: number;
  due: number;
  started: number;
  reviews: number;
}

export async function getStudyStats(): Promise<StudyStats> {
  const db = getDb();
  const now = Date.now();
  const [total, due, started, reviews] = await Promise.all([
    db.cards.count(),
    db.cards.where("dueMs").belowOrEqual(now).count(),
    db.cards.where("state").above(0).count(),
    db.reviews.count(),
  ]);
  return { total, due, started, reviews };
}

export function getDueCards(limit = BATCH_SIZE): Promise<CardRow[]> {
  return getDb().cards.where("dueMs").belowOrEqual(Date.now()).limit(limit).toArray();
}

/** When nothing is due, pull the cards that are closest to their due date. */
export function getAheadCards(limit = BATCH_SIZE): Promise<CardRow[]> {
  return getDb().cards.orderBy("dueMs").limit(limit).toArray();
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
