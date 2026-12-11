import Link from "next/link";

import metaJson from "@/content/meta.json";
import { levelRange, type AppMeta } from "@/lib/meta";

const meta = metaJson as AppMeta;

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-16 sm:py-24">
      <div className="flex items-center gap-3">
        <span className="seal" aria-hidden="true">
          汉
        </span>
        <div>
          <p className="eyebrow">汉语 · HSK 3.0</p>
          <p className="mt-1 text-xs tracking-wide text-muted">
            Levels {levelRange(meta.levels)} · {meta.wordCount.toLocaleString("en-US")} words
          </p>
        </div>
      </div>

      <h1 className="mt-10 font-display text-6xl leading-[0.95] tracking-tight text-ink sm:text-7xl">
        Mandarin HSK
      </h1>
      <p className="mt-5 font-cjk text-2xl text-ink-soft">学中文，从一字一句开始</p>
      <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-ink-soft">
        Vocabulary, spaced repetition and tone practice in one quiet place. Your progress
        stays on this device.
      </p>

      <div className="mt-9 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/study"
          className="group inline-flex items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-paper transition-colors hover:bg-[#3a2f23]"
        >
          Start studying
          <span className="text-gold-soft transition-transform group-hover:translate-x-0.5">
            →
          </span>
        </Link>
        <Link
          href="/tone"
          className="inline-flex items-center justify-center gap-2 rounded-full border border-line bg-white/45 px-6 py-3 text-sm font-medium text-ink transition-colors hover:bg-white/70"
        >
          Tone lab
        </Link>
        <Link
          href="/characters"
          className="inline-flex items-center justify-center gap-2 rounded-full border border-line bg-white/45 px-6 py-3 text-sm font-medium text-ink transition-colors hover:bg-white/70"
        >
          Characters
          <span className="font-cjk text-base leading-none">汉字</span>
        </Link>
      </div>

      <div className="mt-16 flex items-center gap-4">
        <div className="h-px flex-1 bg-line" />
        <p className="font-cjk text-sm text-muted">千里之行，始于足下</p>
        <div className="h-px flex-1 bg-line" />
      </div>
      <p className="mt-2 text-center text-[11px] tracking-wide text-muted">
        A journey of a thousand miles begins with a single step.
      </p>
    </main>
  );
}
