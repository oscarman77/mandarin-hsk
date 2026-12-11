"use client";

import { useMemo, useState } from "react";

import type { CharacterEntry } from "@/lib/characters";

const PAGE_SIZE = 60;

function fold(value: string): string {
  return value
    .replace(/ü/g, "v")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function CharacterBrowser({
  characters,
  counts,
}: {
  characters: CharacterEntry[];
  counts: Record<string, number>;
}) {
  const [level, setLevel] = useState(1);
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);

  const levels = useMemo(
    () =>
      Object.keys(counts)
        .map(Number)
        .filter((value) => Number.isInteger(value) && (counts[String(value)] ?? 0) > 0)
        .sort((a, b) => a - b),
    [counts],
  );

  const levelRange =
    levels.length > 0
      ? levels[0] === levels[levels.length - 1]
        ? `HSK ${levels[0]}`
        : `HSK ${levels[0]}–${levels[levels.length - 1]}`
      : "HSK";

  const searching = query.trim().length > 0;

  const filtered = useMemo(() => {
    const needle = fold(query.trim());

    return characters.filter((entry) => {
      if (!needle) return entry.level === level;

      return (
        entry.char.includes(needle) ||
        (entry.traditional ? entry.traditional.includes(needle) : false) ||
        entry.readings.some(
          (reading) =>
            fold(reading.pinyin).includes(needle) ||
            fold(reading.meaning).includes(needle),
        )
      );
    });
  }, [characters, level, query]);

  const shown = filtered.slice(0, visible);

  return (
    <div>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label="HSK level">
          {levels.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setLevel(value);
                setQuery("");
                setVisible(PAGE_SIZE);
              }}
              aria-pressed={level === value}
              className={`chip px-3 py-1.5 text-xs transition-colors ${
                level === value
                  ? "border-cinnabar bg-cinnabar/10 text-[#8f3528]"
                  : "hover:text-cinnabar"
              }`}
            >
              HSK {value}
              <span className="ml-1.5 text-muted">{counts[String(value)] ?? 0}</span>
            </button>
          ))}
        </div>

        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setVisible(PAGE_SIZE);
          }}
          placeholder="Search all levels by character, pinyin or meaning"
          aria-label="Search characters"
          className="w-full rounded-full border border-line bg-white/55 px-4 py-2.5 text-sm text-ink placeholder:text-muted focus:bg-white/80 sm:max-w-xs"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted">
        <span>
          {searching
            ? `${filtered.length} match${filtered.length === 1 ? "" : "es"} across ${levelRange} for “${query.trim()}”`
            : `${filtered.length} characters`}
        </span>
        {shown.length < filtered.length ? (
          <span>
            showing {shown.length} of {filtered.length}
          </span>
        ) : null}
      </div>

      {shown.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((entry) => (
            <CharacterCard key={entry.char} entry={entry} showLevel={searching} />
          ))}
        </div>
      ) : (
        <p className="panel-solid mt-3 p-6 text-center text-sm text-ink-soft">
          No characters match that search.
        </p>
      )}

      {shown.length < filtered.length ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => setVisible((value) => value + PAGE_SIZE)}
            className="rounded-full border border-line bg-white/45 px-6 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-white/70"
          >
            Show {Math.min(PAGE_SIZE, filtered.length - shown.length)} more
          </button>
        </div>
      ) : null}
    </div>
  );
}

function CharacterCard({ entry, showLevel }: { entry: CharacterEntry; showLevel?: boolean }) {
  return (
    <article className="panel-solid character-card p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="font-cjk text-4xl leading-none text-ink">{entry.char}</span>
        {entry.traditional ? (
          <span className="font-cjk text-xs leading-none text-muted">{entry.traditional}</span>
        ) : null}
      </div>

      <div className="mt-2 space-y-1.5">
        {entry.readings.map((reading) => (
          <div key={reading.numeric}>
            <div className="font-display text-sm leading-none text-gold">{reading.pinyin}</div>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-soft">
              {reading.meaning}
            </p>
          </div>
        ))}
      </div>

      {showLevel ? (
        <div className="mt-2 text-[9px] uppercase tracking-[0.2em] text-muted">
          HSK {entry.level}
        </div>
      ) : null}
    </article>
  );
}
