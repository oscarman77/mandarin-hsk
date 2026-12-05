# Mandarin HSK

A local-first Mandarin learning app built around the new HSK 3.0 standard (levels 1–9).

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript
- **Tailwind CSS v4**
- **Dexie** (IndexedDB) for progress and review history
- **ts-fsrs** for spaced repetition (FSRS)
- **pitchfinder** for on-device tone analysis (F0 contours)
- Pre-generated model audio served as static files

No backend, no database, no accounts. Deploys as a static/SSR app on Vercel or
Cloudflare Pages.

## Decisions

- **Local-first.** Progress lives on the device in IndexedDB. Backup is JSON
  export/import; accounts and sync can be added later without changing the
  review-log format.
- **No Flask or FastAPI.** Nothing in the MVP needs a server. If pronunciation
  scoring via a cloud API is added later, a single Next.js route handler is
  enough to keep the key server-side.
- **Tone feedback is measured, not transcribed.** Cloud ASR is biased toward the
  expected word and hides learner errors. Instead, track F0 per syllable, convert
  to semitones above the learner's calibrated baseline, and compare to the tone
  1–4 + neutral contours. Feedback is rule-based and specific
  ("Tone 3 should dip low, then rise").
- **Content order.** Seed HSK 3.0 levels 1–4 first (well-resourced); 7–9 is a
  single band with thinner example sentences and audio.
- **Scope.** Pronunciation scoring is online-only and optional; flashcards, SRS
  and review work offline.

## Scripts

```bash
npm run dev    # development server
npm run build  # production build
npm start      # serve the production build
npm run lint   # eslint
```

Node 20+ is required. On this machine Node is managed by `fnm`; run commands with
`fnm exec --using default -- npm ...` if `node` is not on `PATH`.

## Layout

```
src/app/      routes and layout
src/lib/      SRS, IndexedDB and tone-analysis modules (to add)
content/      HSK vocabulary JSON and audio (to add)
```

## Status

The tone lab at `/tone` is a working spike:

- record one syllable (or run the built-in synthetic sample without a mic)
- F0 tracked with YIN, trimmed to the longest voiced run, converted to semitones
- contour compared with the tone 1–4 template, with rule-based verbal feedback

`npm run check:tone` prints a shape score matrix and pushes synthetic audio through
the full YIN → contour → assessment chain. It is the quick regression check for the
classifier; extend it with real recordings as they are collected.

Not built yet: lessons, HSK vocabulary data, the Dexie review store and FSRS
scheduling.
