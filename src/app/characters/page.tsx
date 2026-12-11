import type { Metadata } from "next";
import Link from "next/link";

import charactersData from "@/content/characters.json";
import type { CharacterEntry, CharacterFile } from "@/lib/characters";

export const metadata: Metadata = {
  title: "Characters · Mandarin HSK",
  description: "HSK 3.0 Chinese characters with pinyin and meanings, grouped by level.",
};

const file = charactersData as CharacterFile;

export default function CharactersPage() {
  const levels = [1, 2].filter((level) => (file.counts[String(level)] ?? 0) > 0);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm text-ink-soft transition-colors hover:text-cinnabar">
          ← Mandarin HSK
        </Link>
        <Link href="/study" className="text-sm text-ink-soft transition-colors hover:text-cinnabar">
          Study →
        </Link>
      </div>

      <div className="mt-8">
        <p className="eyebrow">汉字 · HSK 3.0</p>
        <h1 className="mt-2 font-display text-4xl leading-none tracking-tight text-ink sm:text-5xl">
          Characters
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-soft">
          {file.characters.length} characters from HSK levels 1–2, with pinyin and meanings.
          Readings are ordered by how often they appear in the vocabulary.
        </p>
      </div>

      <nav className="mt-6 flex flex-wrap gap-2" aria-label="HSK levels">
        {levels.map((level) => (
          <a
            key={level}
            href={`#hsk-${level}`}
            className="chip px-3 py-1.5 text-xs transition-colors hover:text-cinnabar"
          >
            HSK {level}
            <span className="ml-1.5 text-muted">{file.counts[String(level)]}</span>
          </a>
        ))}
      </nav>

      {levels.map((level) => {
        const characters = file.characters.filter((entry) => entry.level === level);
        return (
          <section key={level} id={`hsk-${level}`} className="mt-10 scroll-mt-6">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-2xl text-ink">HSK {level}</h2>
              <span className="text-xs text-muted">{characters.length} characters</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {characters.map((entry) => (
                <CharacterCard key={entry.char} entry={entry} />
              ))}
            </div>
          </section>
        );
      })}

      <div className="mt-12 flex justify-center">
        <a href="#" className="chip px-3 py-1.5 text-xs transition-colors hover:text-cinnabar">
          Back to top ↑
        </a>
      </div>
    </main>
  );
}

function CharacterCard({ entry }: { entry: CharacterEntry }) {
  return (
    <article className="panel p-3">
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
    </article>
  );
}
