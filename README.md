# Mandarin HSK

A local-first Mandarin learning app for the new HSK 3.0 standard. It currently has two
working pieces: an FSRS review session and an on-device tone lab.

## Features

- **`/study`** — 1,256 HSK 3.0 level 1–2 words, scheduled with FSRS-6. Progress lives in
  IndexedDB; rating buttons preview the next interval.
- **`/tone`** — record one syllable, see its pitch contour against the ideal tone, and get
  specific spoken-style feedback ("Tone 3 falls low in the middle before rising").
  A synthetic sample runs the whole analyser without a microphone.

No backend, no accounts, no uploads. Deploys as a static/SSR app on Vercel or Cloudflare
Pages.

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript
- **Tailwind CSS v4**
- **Dexie** (IndexedDB) for cards and review history
- **ts-fsrs** for spaced repetition (FSRS-6)
- **pitchy** (MIT, McLeod pitch method) for on-device tone analysis
- Bundled vocabulary JSON served from `public/data/`

## Decisions

- **Local-first.** Progress lives on the device. Backup is JSON export/import; accounts and
  sync can be added later without changing the review-log format.
- **No Flask or FastAPI.** Nothing in the MVP needs a server. If cloud pronunciation
  scoring is added later, a single Next.js route handler is enough to keep the key
  server-side.
- **Tone feedback is measured, not transcribed.** Cloud ASR is biased toward the expected
  word and hides learner errors. Instead, track F0 per syllable, convert to semitones, and
  compare the shape to tone templates. Feedback is rule-based.
- **FSRS-6, not FSRS-7.** FSRS-7 lets the model override learning steps, sending a brand-new
  card straight to a multi-day interval. FSRS-6 with `1m`/`10m` steps fits a first pass
  through vocabulary better.
- **Level 1–2 first.** Levels 1–4 are well-resourced; 7–9 is a single band with thinner
  example sentences and audio.

## Content pipeline

`public/data/hsk.json` is generated, not hand-edited. `npm run build:content`:

1. reads the raw lists from `.cache/hsk/` (or downloads them from a pinned commit),
2. keeps the first form of each entry, trims meanings to three, and normalises the schema,
3. validates counts, ids and duplicates, and writes the bundle.

Source: [drkameleon/complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary)
at commit `7ac65bf`, which is MIT licensed and derives definitions from CC-CEDICT. The
digitised list has 506 level-1 and 750 level-2 entries; community counts can differ by a
handful of entries from the official PDF. See [NOTICE.md](./NOTICE.md).

## Scripts

```bash
npm run dev           # development server
npm run build         # production build
npm start             # serve the production build
npm run lint          # eslint
npm run check:tone    # classifier matrix + synthetic audio regression check
npm run build:content # regenerate public/data/hsk.json
```

Node 20+ is required. On this machine Node is managed by `fnm`; use
`fnm exec --using default -- npm ...` if `node` is not on `PATH`.

## Layout

```
src/app/          routes (/ , /study, /tone)
src/components/   study session and tone lab client components
src/lib/          Dexie schema, seeding, FSRS wrappers, study queries
src/lib/tone/     pitch tracking, contour features, scoring and feedback
public/data/      generated HSK 3.0 vocabulary bundle
scripts/          content pipeline and regression checks
```

## Status

Working: seeding, review queue, FSRS scheduling, review log, tone assessment.

Not built yet: JSON export/import of progress, example sentences, audio, browsing/search,
linking a word to a tone drill, and lessons. The tone thresholds are tuned on synthetic
signals and still need real recordings.
