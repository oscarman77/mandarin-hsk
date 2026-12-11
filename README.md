# Mandarin HSK

A local-first Mandarin learning app for the new HSK 3.0 standard. It currently has three
working pieces: an FSRS review session, an on-device tone lab and a character index.

## Features

- **`/study`** — 5,363 HSK 3.0 level 1–6 words, scheduled with FSRS-6. Progress lives in
  IndexedDB; rating buttons preview the next interval. Filter the queue by HSK level, shuffle
  the due cards, and switch to a 20-question multiple-choice test that checks recall without
  changing the FSRS schedule. Part of speech appears in plain words before the meaning, and
  the HSK-relevant sense is listed first. Each card shows up to two graded example sentences
  with pinyin and translation, with the target word highlighted.
- **`/tone`** — record one syllable, see its pitch against a **native-speaker range**
  extracted from real recordings, and get specific spoken-style feedback ("Tone 3 falls
  low in the middle before rising"). Native reference audio is available for all four
  tones; a synthetic sample runs the analyser without a microphone.
- **`/characters`** — 1,800 HSK 1–6 characters with pinyin and meanings, grouped by level.
  Search across all six levels by character, pinyin or English; 60 load at a time with
  "Show more" to keep the list fast on phones.

No backend, no accounts, no uploads. Deploys as a static/SSR app on Vercel or Cloudflare
Pages.

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript
- **Tailwind CSS v4**
- **Dexie** (IndexedDB) for cards and review history
- **ts-fsrs** for spaced repetition (FSRS-6)
- **pitchy** (MIT, McLeod pitch method) for on-device tone analysis
- **Cormorant Garamond** for display text, **Noto Serif SC** for hanzi, **Geist** for UI
- Bundled vocabulary JSON served from `public/data/`

## Design

Warm paper, ink, cinnabar and gold, with a hazy pagoda behind a paper veil. Panels are
translucent, so the illustration never competes with the characters or example sentences.
On wide screens the pagoda moves to the right, away from the text column.

The background is chosen at build/request time:

- drop a photo at `public/images/pagoda.jpg` (or `.jpeg`, `.png`, `.webp`) and it is used
  automatically;
- without one, `public/images/pagoda.svg` is used as a low-contrast placeholder.

The app uses one fixed light theme; `dark:` utilities are scoped to a `.dark` class that is
never added, so an OS dark mode cannot wash out the palette. Noto Serif SC loads from
Google Fonts at runtime and falls back to Songti/SimSun when offline.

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
- **Levels 1–6 first.** Levels 1–4 are well-resourced and 5–6 reasonably so; 7–9 is a single
  band with thinner example sentences and audio.

## Content pipeline

`public/data/hsk.json` is generated, not hand-edited. `npm run build:content`:

1. reads the raw word lists for levels 1–6, official HSK pinyin table and sentence dataset
   from `.cache/` (or downloads them from pinned commits),
2. selects the CC-CEDICT form whose reading matches the official HSK pinyin, trims meanings
   to three, and normalises the schema,
3. aligns each sentence's tokens to character offsets, then links every word to up to two
   sentences that use it as a real token (or reduplication, e.g. 爸 → 爸爸),
4. validates counts, ids, duplicates and example coverage, and writes the bundle;
5. builds `src/content/characters.json` from the official character list, with readings and
   glosses from CC-CEDICT, ordered by their frequency in the vocabulary.

Source: [drkameleon/complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary)
at commit `7ac65bf`, which is MIT licensed and derives definitions from CC-CEDICT. The
digitised list has 506 level-1, 750 level-2, 953 level-3, 972 level-4, 1,059 level-5 and
1,123 level-6 entries; community counts can differ by a handful of entries from the
official PDF. See [NOTICE.md](./NOTICE.md).

Readings and part of speech come from the HSK website data in
[ivankra/hsk30](https://github.com/ivankra/hsk30) at commit `4ff9e39`. Matching that
pinyin is what selects 比 `bǐ` "to compare" over 比 `Bǐ` "Belgium". 98.5% of words match an
official row; the rest fall back to a lowercase, non-variant CC-CEDICT reading.

Example sentences come from
[no7z/hsk-sentences-audio](https://github.com/no7z/hsk-sentences-audio) at commit
`593509c` (CC BY-SA 4.0). 5,282 of 5,363 words (98.5%) have at least one; words without a
confident match show no example rather than a misleading substring match. A short curated
override list covers words that only occur inside a token, such as 差 in 差一点儿 and 子
in 桌子.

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
src/content/      generated character index
public/data/      generated HSK 3.0 vocabulary bundle
scripts/          content pipeline and regression checks
```

## Status

Working: seeding, review queue, FSRS scheduling, review log, example sentences, tone
assessment, and a searchable character index for HSK levels 1–6.

Not built yet: JSON export/import of progress, sentence audio, browsing/search, linking a
word to a tone drill, and lessons. The tone thresholds are tuned on synthetic signals and
still need real recordings.
