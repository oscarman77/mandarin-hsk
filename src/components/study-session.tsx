"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import metaJson from "@/content/meta.json";
import type { CardRow } from "@/lib/db";
import { levelRange, type AppMeta } from "@/lib/meta";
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

const meta = metaJson as AppMeta;

const RATINGS: { grade: Grade; label: string; tone: string }[] = [
  {
    grade: Rating.Again,
    label: "Again",
    tone: "border-cinnabar/30 bg-cinnabar/10 text-[#8f3528] hover:bg-cinnabar/15",
  },
  {
    grade: Rating.Hard,
    label: "Hard",
    tone: "border-gold/35 bg-gold/10 text-[#84601f] hover:bg-gold/15",
  },
  {
    grade: Rating.Good,
    label: "Good",
    tone: "border-jade/35 bg-jade/10 text-jade hover:bg-jade/15",
  },
  {
    grade: Rating.Easy,
    label: "Easy",
    tone: "border-[#3f5f6b]/35 bg-[#3f5f6b]/10 text-[#35515c] hover:bg-[#3f5f6b]/15",
  },
];

const POS_LABELS: Record<string, string> = {
  adv: "adverb",
  d: "adverb",
  ad: "adverb",
  v: "verb",
  vn: "verb",
  vd: "verb",
  n: "noun",
  ng: "noun",
  nr: "name",
  ns: "place",
  nz: "proper noun",
  adj: "adjective",
  a: "adjective",
  an: "adjective",
  prep: "preposition",
  p: "preposition",
  conj: "conjunction",
  c: "conjunction",
  pron: "pronoun",
  r: "pronoun",
  num: "number",
  m: "measure word",
  q: "measure word",
  aux: "particle",
  ptc: "particle",
  u: "particle",
  y: "particle",
  int: "interjection",
  e: "interjection",
  t: "time word",
  s: "place word",
  f: "direction word",
  i: "idiom",
  l: "expression",
};

function posLabel(code: string): string {
  return POS_LABELS[code.toLowerCase()] ?? code;
}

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
    <main className="mx-auto w-full max-w-xl flex-1 px-5 py-10 sm:py-14">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="text-sm text-ink-soft transition-colors hover:text-cinnabar"
        >
          ← Mandarin HSK
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/characters"
            className="text-sm text-ink-soft transition-colors hover:text-cinnabar"
          >
            Characters
          </Link>
          <Link
            href="/tone"
            className="text-sm text-ink-soft transition-colors hover:text-cinnabar"
          >
            Tone lab →
          </Link>
        </div>
      </div>

      <div className="mt-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl leading-none tracking-tight text-ink">Study</h1>
          <p className="mt-2 font-cjk text-sm text-muted">温故而知新</p>
        </div>
        <p className="max-w-[13rem] text-right text-xs leading-relaxed text-ink-soft">
          HSK 3.0 levels {levelRange(meta.levels)}, scheduled with FSRS.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-2 text-center">
        <Stat label="due" value={stats?.due ?? "—"} />
        <Stat label="started" value={stats?.started ?? "—"} />
        <Stat label="words" value={stats?.total ?? "—"} />
      </div>

      {error ? (
        <div className="panel mt-4 border-cinnabar/30 px-4 py-3 text-sm text-[#8f3528]">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 font-medium underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="mt-10 text-sm text-ink-soft">Loading your cards…</p>
      ) : current ? (
        <>
          <div className="mt-6 flex items-center justify-between text-xs text-muted">
            <span className="chip">HSK {current.level}</span>
            <span className="tracking-wide">
              {index + 1} / {queue.length}
              {mode === "ahead" ? " · ahead of schedule" : ""}
            </span>
          </div>

          <section className="panel mt-3 p-6 sm:p-8">
            <div className="text-center">
              <div className="font-cjk text-6xl font-semibold leading-tight text-ink sm:text-7xl">
                {current.simplified}
              </div>
              <div className="mt-3 font-display text-xl text-gold">{current.pinyin}</div>
              {current.traditional ? (
                <div className="mt-1 font-cjk text-sm text-muted">
                  繁体 {current.traditional}
                </div>
              ) : null}
              {current.pos.length > 0 ? (
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  {[...new Set(current.pos.map(posLabel))].map((label) => (
                    <span key={label} className="chip">
                      {label}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="mt-6 w-full rounded-full bg-cinnabar px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-[#8b3327]"
              >
                Show meaning
              </button>
            ) : (
              <div className="mt-5">
                <ul className="space-y-1.5 text-center">
                  {current.meanings.map((meaning, index) => (
                    <li
                      key={meaning}
                      className={
                        index === 0
                          ? "text-[17px] font-medium leading-snug text-ink"
                          : "text-sm leading-snug text-ink-soft"
                      }
                    >
                      {meaning}
                    </li>
                  ))}
                </ul>

                {current.classifiers.length > 0 ? (
                  <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                    {current.classifiers.map((classifier) => (
                      <span key={classifier} className="chip">
                        量 {classifier}
                      </span>
                    ))}
                  </div>
                ) : null}

                {current.examples.length > 0 ? (
                  <div className="mt-5 border-t border-line pt-4">
                    <p className="eyebrow text-[10px]">例句</p>
                    <div className="mt-2 space-y-2.5">
                      {current.examples.map((example) => (
                        <figure key={example.id} className="panel-soft px-4 py-3">
                          <p className="font-cjk text-[17px] leading-relaxed text-ink">
                            {example.chinese.slice(0, example.start)}
                            <mark>{example.chinese.slice(example.start, example.end)}</mark>
                            {example.chinese.slice(example.end)}
                          </p>
                          <p className="mt-1 font-display text-[13px] font-medium text-gold">
                            {example.pinyin}
                          </p>
                          <p className="mt-1 text-sm leading-snug text-ink-soft">
                            {example.english}
                          </p>
                        </figure>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="mt-5 grid grid-cols-4 gap-2">
                  {RATINGS.map((rating) => (
                    <button
                      key={rating.grade}
                      type="button"
                      onClick={() => rate(rating.grade)}
                      disabled={saving}
                      className={`rounded-xl border px-2 py-2.5 text-center transition-colors disabled:opacity-60 ${rating.tone}`}
                    >
                      <span className="block text-sm font-medium">{rating.label}</span>
                      <span className="mt-0.5 block font-display text-[11px] opacity-75">
                        {previews[rating.grade] ?? "…"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <p className="mt-3 text-center text-xs text-muted">
            {saving ? "Saving…" : "Rate honestly — the schedule adapts to you."}
          </p>
        </>
      ) : (
        <section className="panel mt-8 p-6 sm:p-8">
          <p className="eyebrow text-[10px]">all caught up</p>
          <p className="mt-2 font-display text-3xl text-ink">Nothing due right now.</p>
          <p className="mt-2 text-sm text-ink-soft">
            {stats
              ? `${stats.started} of ${stats.total} words started · ${stats.reviews} reviews logged.`
              : "Come back when your next cards are due."}
          </p>
          <button
            type="button"
            onClick={studyAhead}
            className="mt-5 w-full rounded-full border border-line bg-white/45 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-white/70"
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
    <div className="panel px-2 py-3">
      <div className="font-display text-2xl leading-none text-ink">{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted">{label}</div>
    </div>
  );
}
