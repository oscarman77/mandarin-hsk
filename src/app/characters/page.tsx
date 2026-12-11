import type { Metadata } from "next";
import Link from "next/link";

import { CharacterBrowser } from "@/components/character-browser";
import charactersData from "@/content/characters.json";
import type { CharacterFile } from "@/lib/characters";

export const metadata: Metadata = {
  title: "Characters · Mandarin HSK",
  description: "HSK 3.0 Chinese characters with pinyin and meanings, grouped by level.",
};

const file = charactersData as CharacterFile;

const levels = Object.keys(file.counts)
  .map(Number)
  .filter((value) => Number.isInteger(value) && value > 0)
  .sort((a, b) => a - b);

const levelRange =
  levels.length > 0
    ? levels[0] === levels[levels.length - 1]
      ? `HSK level ${levels[0]}`
      : `HSK levels ${levels[0]}–${levels[levels.length - 1]}`
    : "HSK levels";

export default function CharactersPage() {
  return (
    <main className="characters-page mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm text-ink-soft transition-colors hover:text-cinnabar">
          ← Mandarin HSK
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/study"
            className="text-sm text-ink-soft transition-colors hover:text-cinnabar"
          >
            Study →
          </Link>
          <Link
            href="/tone"
            className="text-sm text-ink-soft transition-colors hover:text-cinnabar"
          >
            Tone lab →
          </Link>
        </div>
      </div>

      <div className="mt-8">
        <p className="eyebrow">汉字 · HSK 3.0</p>
        <h1 className="mt-2 font-display text-4xl leading-none tracking-tight text-ink sm:text-5xl">
          Characters
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-soft">
          {file.characters.length.toLocaleString("en-US")} characters from {levelRange}, with
          pinyin and meanings. Switch level, search by character, pinyin or English, and load
          more as you go.
        </p>
      </div>

      <CharacterBrowser characters={file.characters} counts={file.counts} />
    </main>
  );
}
