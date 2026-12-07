import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-8 px-6 py-16">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-indigo-500">HSK 3.0</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Mandarin HSK</h1>
        <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">
          Local-first vocabulary and tone practice. 1,256 words from levels 1–2, scheduled with
          FSRS, and progress that stays on this device.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <Link
          href="/study"
          className="inline-flex w-fit items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-indigo-500"
        >
          Start studying
          <span aria-hidden="true">→</span>
        </Link>
        <Link
          href="/tone"
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-zinc-300 px-5 py-3 text-sm font-medium transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Open the tone lab
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      <p className="text-sm text-zinc-500">
        No account, no uploads. Export and sync arrive with accounts later.
      </p>
    </main>
  );
}
