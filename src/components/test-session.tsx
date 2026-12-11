"use client";

import { useEffect, useState } from "react";

import {
  getTestQuestions,
  type LevelFilter,
  type TestQuestion,
} from "@/lib/study";

type LoadState =
  | { key: string; status: "ready"; questions: TestQuestion[] }
  | { key: string; status: "error"; message: string };

function resultCopy(percent: number): { headline: string; detail: string } {
  if (percent >= 90) {
    return {
      headline: "Excellent",
      detail: "Almost every word landed. Keep this set warm.",
    };
  }
  if (percent >= 70) {
    return {
      headline: "Good",
      detail: "A solid pass — a little review will close the gap.",
    };
  }
  if (percent >= 50) {
    return {
      headline: "Keep going",
      detail: "Halfway there. One more pass will help it stick.",
    };
  }
  return {
    headline: "More review needed",
    detail: "Take another look at the deck, then come back and try again.",
  };
}

export function TestSession({
  level,
  onExit,
}: {
  level: LevelFilter;
  onExit: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<LoadState | null>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const requestKey = `${String(level)}:${attempt}`;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const next = await getTestQuestions(level, 20);
        if (cancelled) return;

        setLoad({ key: requestKey, status: "ready", questions: next });
        setIndex(0);
        setSelected(null);
        setScore(0);
        setFinished(false);
      } catch (cause) {
        if (cancelled) return;

        setLoad({
          key: requestKey,
          status: "error",
          message:
            cause instanceof Error && cause.message
              ? cause.message
              : "Could not build your test.",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [level, requestKey]);

  const active = load?.key === requestKey ? load : null;
  const failure =
    active?.status === "error" ? active : null;
  const questions = active?.status === "ready" ? active.questions : null;
  const current = questions?.[index] ?? null;
  const answered = selected !== null;
  const levelLabel = level === "all" ? "All levels" : `HSK ${level}`;

  function retry() {
    setAttempt((value) => value + 1);
  }

  function choose(option: string) {
    if (!current || selected !== null) return;

    setSelected(option);
    if (option === current.correct) {
      setScore((value) => value + 1);
    }
  }

  function advance() {
    if (!questions) return;

    if (index + 1 < questions.length) {
      setIndex((value) => value + 1);
      setSelected(null);
      return;
    }

    setFinished(true);
  }

  if (failure) {
    return (
      <div className="w-full">
        <section className="panel border-cinnabar/30 p-6 sm:p-8" role="alert">
          <p className="eyebrow text-[10px] text-cinnabar">could not load</p>
          <p className="mt-2 font-display text-2xl leading-tight text-ink">
            The test could not be built.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {failure.message}
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={retry}
              className="inline-flex flex-1 items-center justify-center rounded-full bg-cinnabar px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-[#8b3327]"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex flex-1 items-center justify-center rounded-full border border-line bg-white/45 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-white/70"
            >
              Back to review
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!questions) {
    return (
      <div className="w-full">
        <section className="panel p-6 sm:p-8" aria-live="polite" aria-busy="true">
          <p className="eyebrow text-[10px]">quiz</p>
          <p className="mt-2 font-display text-2xl leading-tight text-ink">
            Building your test…
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Pulling words from your collection.
          </p>
        </section>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="w-full">
        <section className="panel p-6 sm:p-8">
          <p className="eyebrow text-[10px]">no questions</p>
          <p className="mt-2 font-display text-2xl leading-tight text-ink">
            Nothing to test yet.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            There are no words for this level yet. Add or seed some cards, then
            try again.
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={retry}
              className="inline-flex flex-1 items-center justify-center rounded-full bg-cinnabar px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-[#8b3327]"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex flex-1 items-center justify-center rounded-full border border-line bg-white/45 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-white/70"
            >
              Back to review
            </button>
          </div>
        </section>
      </div>
    );
  }

  const total = questions.length;

  if (finished) {
    const percent = Math.round((score / total) * 100);
    const { headline, detail } = resultCopy(percent);

    return (
      <div className="w-full">
        <section
          className="panel p-6 text-center sm:p-8"
          role="status"
          aria-live="polite"
        >
          <p className="eyebrow text-[10px]">test complete</p>
          <p className="mt-3 font-display text-3xl leading-tight text-ink">
            You scored {score} / {total} ({percent}%)
          </p>
          <p className="mt-3 font-display text-2xl text-gold">{headline}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">{detail}</p>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={retry}
              className="inline-flex flex-1 items-center justify-center rounded-full bg-cinnabar px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-[#8b3327]"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex flex-1 items-center justify-center rounded-full border border-line bg-white/45 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-white/70"
            >
              Back to review
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!current) {
    return null;
  }

  const isRight = selected === current.correct;

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="chip">{levelLabel}</span>
        <p
          className="text-xs tracking-wide text-muted"
          aria-live="polite"
        >
          Question {index + 1} / {total} · Score {score}
        </p>
      </div>

      <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div
          className="h-full rounded-full bg-gold transition-all"
          style={{
            width: `${((index + (answered ? 1 : 0)) / total) * 100}%`,
          }}
        />
      </div>

      <section className="panel mt-3 p-5 sm:p-8">
        <div className="text-center">
          <div className="font-cjk text-6xl font-semibold leading-tight text-ink">
            {current.simplified}
          </div>
          <p className="mt-3 text-sm text-muted">What does this mean?</p>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {current.options.map((option) => {
            const isCorrectOption = option === current.correct;
            const isSelectedOption = option === selected;

            let tone = "border-line bg-white/45 text-ink hover:border-gold/40 hover:bg-white/70";
            if (answered) {
              if (isCorrectOption) {
                tone = "border-jade/40 bg-jade/10 text-jade";
              } else if (isSelectedOption) {
                tone = "border-cinnabar/40 bg-cinnabar/10 text-[#8f3528]";
              } else {
                tone = "border-line/60 bg-white/25 text-muted";
              }
            }

            return (
              <button
                key={option}
                type="button"
                onClick={() => choose(option)}
                disabled={answered}
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm leading-snug transition-colors ${tone}`}
              >
                <span className="break-words">{option}</span>
                {answered && isCorrectOption ? (
                  <span aria-hidden="true" className="shrink-0 text-base">
                    ✓
                  </span>
                ) : null}
                {answered && isSelectedOption && !isCorrectOption ? (
                  <span aria-hidden="true" className="shrink-0 text-base">
                    ✕
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {answered ? (
          <div
            className="mt-4 rounded-xl border border-line bg-white/45 px-4 py-3"
            aria-live="polite"
          >
            <p className="font-display text-lg text-gold">{current.pinyin}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              {isRight ? "Correct." : "The answer is"}{" "}
              <span className="font-medium text-ink">{current.correct}</span>
            </p>
          </div>
        ) : null}

        {answered ? (
          <button
            type="button"
            onClick={advance}
            className="mt-4 w-full rounded-full bg-cinnabar px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-[#8b3327]"
          >
            {index + 1 < total ? "Next question" : "See result"}
          </button>
        ) : (
          <p className="mt-4 text-center text-xs text-muted">
            Tap an answer to lock it in.
          </p>
        )}
      </section>
    </div>
  );
}
