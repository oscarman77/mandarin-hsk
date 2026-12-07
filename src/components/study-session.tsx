"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { CardRow } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { Rating, type Grade } from "@/lib/srs";
import {
  applyRating,
  getAheadCards,
  getDueCards,
  getRatingPreviews,
  getStudyStats,
  type StudyStats,
} from "@/lib/study";

const RATINGS: { grade: Grade; label: string; tone: string }[] = [
  {
    grade: Rating.Again,
    label: "Again",
    tone: "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20",
  },
  {
    grade: Rating.Hard,
    label: "Hard",
    tone: "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20",
  },
  {
    grade: Rating.Good,
    label: "Good",
    tone: "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20",
  },
  {
    grade: Rating.Easy,
    label: "Easy",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20",
  },
];

type Mode = "due" | "ahead" | "done";

export function StudySession() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<CardRow[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [stats, setStats] = useState<StudyStats | null>(null);
  const [previews, setPreviews] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<Mode>("due");

  const current = queue[index] ?? null;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        await ensureSeeded();
        const [cards, nextStats] = await Promise.all([getDueCards(), getStudyStats()]);
        if (cancelled) return;

        setStats(nextStats);
        setQueue(cards);
        setMode(cards.length > 0 ? "due" : "done");
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not load your study data.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;

    getRatingPreviews(current)
      .then((next) => {
        if (!cancelled) setPreviews(next);
      })
      .catch(() => {
        // Intervals are cosmetic; a failure just shows "…" on the buttons.
      });

    return () => {
      cancelled = true;
    };
  }, [current]);

  const rate = useCallback(
    async (grade: Grade) => {
      if (!current || saving) return;

      setSaving(true);
      setError(null);
      try {
        await applyRating(current, grade);
        setStats(await getStudyStats());

        if (index + 1 < queue.length) {
          setIndex(index + 1);
          setRevealed(false);
          setPreviews({});
          return;
        }

        const cards = await getDueCards();
        setQueue(cards);
        setIndex(0);
        setRevealed(false);
        setPreviews({});
        setMode(cards.length > 0 ? "due" : "done");
      } catch {
        setError("Could not save that review. Try again.");
      } finally {
        setSaving(false);
      }
    },
    [current, index, queue.length, saving],
  );

  async function studyAhead() {
    setLoading(true);
    setError(null);
    try {
      const cards = await getAheadCards();
      setQueue(cards);
      setIndex(0);
      setRevealed(false);
      setMode(cards.length > 0 ? "ahead" : "done");
    } catch {
      setError("Could not load cards.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl px-5 py-10 sm:py-14">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="text-sm text-zinc-500 transition-colors hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          ← Mandarin HSK
        </Link>
        <Link
          href="/tone"
          className="text-sm text-zinc-500 transition-colors hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          Tone lab →
        </Link>
      </div>

      <h1 className="mt-6 text-3xl font-semibold tracking-tight">Study</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        HSK 3.0 levels 1–2, scheduled with FSRS. Progress stays in this browser.
      </p>

      <div className="mt-6 grid grid-cols-3 gap-2 text-center">
        <Stat label="due" value={stats?.due ?? "—"} />
        <Stat label="started" value={stats?.started ?? "—"} />
        <Stat label="words" value={stats?.total ?? "—"} />
      </div>

      {error ? (
        <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 text-sm font-medium underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="mt-10 text-sm text-zinc-500">Loading your cards…</p>
      ) : current ? (
        <>
          <div className="mt-6 flex items-center justify-between text-xs text-zinc-500">
            <span className="rounded-full border border-zinc-200 px-2 py-0.5 dark:border-zinc-800">
              HSK {current.level}
            </span>
            <span>
              {index + 1} / {queue.length}
              {mode === "ahead" ? " · ahead of schedule" : ""}
            </span>
          </div>

          <section className="mt-2 rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
            <div className="text-center">
              <div className="text-6xl font-semibold tracking-tight">{current.simplified}</div>
              <div className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">{current.pinyin}</div>
              {current.traditional ? (
                <div className="mt-1 text-sm text-zinc-500">traditional: {current.traditional}</div>
              ) : null}
            </div>

            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="mt-6 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-indigo-500"
              >
                Show meaning
              </button>
            ) : (
              <div className="mt-5">
                <ul className="space-y-1 text-center text-zinc-700 dark:text-zinc-300">
                  {current.meanings.map((meaning) => (
                    <li key={meaning}>{meaning}</li>
                  ))}
                </ul>

                {current.pos.length > 0 || current.classifiers.length > 0 ? (
                  <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                    {current.pos.map((pos) => (
                      <span
                        key={pos}
                        className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                      >
                        {pos}
                      </span>
                    ))}
                    {current.classifiers.map((classifier) => (
                      <span
                        key={classifier}
                        className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                      >
                        mw {classifier}
                      </span>
                    ))}
                  </div>
                ) : null}

                {current.examples.length > 0 ? (
                  <div className="mx-auto mt-4 max-w-sm space-y-3 border-t border-zinc-100 pt-4 text-left dark:border-zinc-800">
                    {current.examples.map((example) => (
                      <figure key={example.id}>
                        <p className="text-base leading-relaxed text-zinc-800 dark:text-zinc-200">
                          {example.chinese.slice(0, example.start)}
                          <mark className="rounded bg-indigo-100 px-0.5 font-medium text-indigo-950 dark:bg-indigo-500/25 dark:text-indigo-50">
                            {example.chinese.slice(example.start, example.end)}
                          </mark>
                          {example.chinese.slice(example.end)}
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-500">{example.pinyin}</p>
                        <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{example.english}</p>
                      </figure>
                    ))}
                  </div>
                ) : null}

                <div className="mt-5 grid grid-cols-4 gap-2">
                  {RATINGS.map((rating) => (
                    <button
                      key={rating.grade}
                      type="button"
                      onClick={() => rate(rating.grade)}
                      disabled={saving}
                      className={`rounded-xl border px-2 py-2 text-center transition-colors disabled:opacity-60 ${rating.tone}`}
                    >
                      <span className="block text-sm font-medium">{rating.label}</span>
                      <span className="mt-0.5 block text-[11px] opacity-70">
                        {previews[rating.grade] ?? "…"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <p className="mt-3 text-center text-xs text-zinc-500">
            {saving ? "Saving…" : "Rate honestly — the schedule adapts to you."}
          </p>
        </>
      ) : error ? null : (
        <section className="mt-8 rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">
            all caught up
          </p>
          <p className="mt-2 text-2xl font-semibold">Nothing due right now.</p>
          <p className="mt-2 text-sm text-zinc-500">
            {stats
              ? `${stats.started} of ${stats.total} words started · ${stats.reviews} reviews logged.`
              : "Come back when your next cards are due."}
          </p>
          <button
            type="button"
            onClick={studyAhead}
            className="mt-5 w-full rounded-xl border border-zinc-300 px-4 py-3 text-sm font-medium transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Study 20 cards ahead
          </button>
        </section>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-zinc-200 py-2 dark:border-zinc-800">
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</div>
    </div>
  );
}
