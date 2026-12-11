# Mandarin HSK

A local-first Mandarin learning app for the new HSK 3.0 standard, covering levels 1–6.
Three working pieces: an FSRS review session, an on-device tone lab and a character
browser. No backend, no accounts, no uploads.

## Features

- **`/study`** — 5,363 HSK 3.0 level 1–6 words, scheduled with FSRS-6. Progress lives in
  IndexedDB; rating buttons preview the next interval. Filter the queue by HSK level, shuffle
  the due cards, and switch to a 20-question multiple-choice test that checks recall without
  changing the FSRS schedule. Part of speech appears in plain words before the meaning, and
  the HSK-relevant sense is listed first. Each card shows up to two graded example sentences
  with pinyin and translation, with the target word highlighted.
- **`/tone`** — record one syllable from the microphone, see its pitch against a native-speaker
  range derived from real recordings, and get specific feedback ("Tone 3 falls low in the
  middle before rising"). Native reference audio is available for all four tones. A synthetic
  sample runs the analyser without a microphone.
- **`/characters`** — 1,800 HSK 1–6 characters with pinyin and meanings, grouped by level.
  Search across all six levels by character, pinyin or English; 60 load at a time with
  "Show more" to keep the list fast on phones.

## Screenshots

<img src="docs/screenshots/tone-lab.jpg" width="320" alt="Tone lab: native range band and live contour" />
<img src="docs/screenshots/study-test.jpg" width="320" alt="Study test mode with HSK level picker" />

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript
- **Tailwind CSS v4**
- **Dexie** (IndexedDB) for cards and review history
- **ts-fsrs** for spaced repetition (FSRS-6)
- **pitchy** (MIT, McLeod pitch method) plus an in-repo YIN fallback for tone analysis
- **Cormorant Garamond** for display text, **Noto Serif SC** for hanzi, **Geist** for UI
- Generated JSON content in `public/data/` and `src/content/`

## Design

Warm paper, ink, cinnabar and gold, with a hazy pagoda behind a paper veil. Panels are
translucent; the dense character grid uses flat, opaque cards for scroll performance. On wide
screens the pagoda moves to the right, away from the text column.

The background is chosen at build/request time:

- drop a photo at `public/images/pagoda.jpg` (or `.jpeg`, `.png`, `.webp`) and it is used
  automatically;
- without one, `public/images/pagoda.svg` is used as a low-contrast placeholder.

The app uses one fixed light theme; `dark:` utilities are scoped to a `.dark` class that is
never added, so an OS dark mode cannot wash out the palette. Noto Serif SC loads from Google
Fonts at runtime and falls back to Songti/SimSun when offline.

## What worked

- **Local-first.** One static app, no database server, no auth, no secrets. Each learner's
  progress stays in their browser, which made deployment and privacy trivial.
- **Next.js + TypeScript + Tailwind.** File routing, static rendering and one type system for
  content, storage and UI. `next build` catches most integration mistakes.
- **FSRS-6 with explicit learning steps.** Predictable first-session intervals (`1m`/`10m`)
  and useful rating previews. The scheduler state is small enough to store on each card.
- **A pinned, validated content pipeline.** Downloading from fixed commits and validating
  counts, IDs and example coverage made a 5,000-word bundle reproducible instead of
  hand-maintained.
- **Joining CC-CEDICT to official HSK pinyin.** This fixed a whole class of wrong senses
  (surnames, abbreviations, variant readings) rather than patching individual cards.
- **Token-aligned example sentences.** Matching real tokens (plus a small curated override
  list) keeps examples honest; 5,282 of 5,363 words (98.5%) have at least one.
- **Raw PCM capture + peak normalisation + dual pitch detection.** Avoiding a compressed
  recorder and adding a YIN fallback made quiet and low voices usable without a cloud API.
- **Native tone audio and native-derived contours.** Real recordings are a far better model
  than a drawn “ideal” line, and a tolerance band is more honest than exact tracing.
- **Paged character browser.** 60 cards at a time, client-side search and opaque cards
  removed the scroll jank caused by rendering 600 blurred cards.
- **The test mode.** A separate 20-question quiz gives a quick recall check without
  polluting the FSRS review history.

## What didn't work

- **Cloud ASR as a tone judge.** Whisper/Azure-style transcription is biased toward the
  expected word and tends to “hear” the right tone even when the learner says another. It is
  useful for word recognition, not tone diagnosis, so it was rejected as the primary scorer.
- **`pitchfinder`.** Good detector, but GPL-3.0 is a poor fit for JavaScript served to users.
  Replaced with MIT-licensed `pitchy`.
- **`MediaRecorder` + a 2,048-sample window with strict clarity/RMS gates.** The compressed
  audio and thresholds rejected too many frames on phone microphones. Replaced with raw PCM,
  a 4,096-sample window, lower gates, auto-gain, peak normalisation, gap tolerance and octave
  correction.
- **Idealised tone diagrams.** The parametric curves were too perfect to imitate. Native
  audio is now the reference, and the plot shows a native range band instead of a dashed
  “ideal” line. The raw native contours also needed onset trimming, octave correction and
  modest scaling before they were usable.
- **Taking CC-CEDICT `forms[0]`.** It taught `比 Bǐ` “Belgium” before `bǐ` “to compare”.
  The pipeline now matches the official HSK reading and part of speech.
- **Truncating meanings to the first three.** It dropped the HSK sense of 别 (“don’t”) while
  keeping its literary senses. Adverbial HSK senses are now prioritised.
- **Generic prefix/substring example matching.** It filled gaps but attached wrong senses to
  干, 分 and 通. Replaced with a short validated override list; five words still have no
  example rather than a misleading one.
- **600 translucent, shadowed cards and a fixed blurred backdrop.** This was the main source
  of mobile scroll lag. Fixed with paging, opaque cards, `content-visibility`, lighter
  effects and a non-fixed backdrop on the character page.
- **Cloudflare Quick Tunnels as a sharing strategy.** Great for a five-minute demo, but
  rate-limited (HTTP 429), ephemeral and dependent on the host machine. A Vercel deployment
  is the right permanent link.
- **Local-only with no export.** Still the biggest open risk: clearing site data or switching
  browsers loses progress. Export/import is the next feature, not a nice-to-have.
- **One speaker, scaled native contours.** The reference is practical but narrow; male/female
  options and more speakers are needed before treating it as a pronunciation standard.

## Known gaps / next

- JSON export/import of progress (highest priority).
- Real learner recordings to tune tone thresholds; multiple reference voices; tone sandhi.
- Split duplicate readings such as 地 `de`/`dì` and 干 `gān`/`gàn` into separate cards.
- Levels 7–9, sentence audio, word browsing/search, and actual lessons.
- A permanent deployment (Vercel) and CI/browser tests.

## Key decisions

- **Local-first.** Progress lives on the device. Planned backup is JSON export/import; accounts
  and sync can be added later without changing the review-log format.
- **No Flask or FastAPI.** Nothing in the MVP needs a server. If cloud pronunciation scoring is
  added later, one Next.js route handler is enough to keep the key server-side.
- **Tone feedback is measured, not transcribed.** Track F0, convert to semitones and compare
  the shape to native contours; feedback is rule-based.
- **FSRS-6, not FSRS-7.** FSRS-7 lets the model override learning steps, sending a brand-new
  card straight to a multi-day interval. FSRS-6 with `1m`/`10m` steps fits a first pass
  through vocabulary better.
- **Levels 1–6 first.** Levels 1–4 are well resourced, 5–6 reasonably so; 7–9 is a single band
  with thinner example sentences and audio.

## Content pipeline

`public/data/hsk.json` and `src/content/characters.json` are generated, not hand-edited.
`npm run build:content`:

1. reads the raw word lists for levels 1–6, the official HSK pinyin table and the sentence
   dataset from `.cache/` (or downloads them from pinned commits),
2. selects the CC-CEDICT form whose reading matches the official HSK pinyin, trims meanings
   to three and normalises the schema,
3. aligns each sentence’s tokens to character offsets, then links every word to up to two
   sentences that use it as a real token (or reduplication, e.g. 爸 → 爸爸),
4. validates counts, IDs, duplicates and example coverage, and writes the bundle;
5. builds `src/content/characters.json` from the official character list, with readings and
   glosses from CC-CEDICT, ordered by their frequency in the vocabulary.

Sources:

- [drkameleon/complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary)
  at `7ac65bf` (MIT; definitions via CC-CEDICT). Counts: 506 / 750 / 953 / 972 / 1,059 / 1,123
  for levels 1–6; community counts can differ slightly from the official PDF.
- [ivankra/hsk30](https://github.com/ivankra/hsk30) at `4ff9e39` for official pinyin and part
  of speech. Matching that pinyin is what selects 比 `bǐ` “to compare” over `Bǐ` “Belgium”.
- [no7z/hsk-sentences-audio](https://github.com/no7z/hsk-sentences-audio) at `593509c`
  (CC BY-SA 4.0) for example sentences.
- [audio-cmn](https://github.com/hugolpz/audio-cmn) for the native tone syllables
  (Chen Wang, CC BY-SA). Contours are regenerated with
  `python scripts/extract-tone-templates.py` (requires `praat-parselmouth`).

See [NOTICE.md](./NOTICE.md) for the full attribution and data licences.

## Scripts

```bash
npm run dev           # development server
npm run build         # production build
npm start             # serve the production build
npm run lint          # eslint
npm run check:tone    # classifier matrix + synthetic audio regression check
npm run build:content # regenerate the vocabulary and character bundles
```

Node 24+ is required (`ts-fsrs` 6). On Windows, `run.cmd` starts the dev server; `stop-share.cmd`
stops a local production share.

## Layout

```
src/app/          routes (/, /study, /tone, /characters)
src/components/   study, test, tone lab, tone reference, character browser
src/lib/          Dexie schema, seeding, FSRS wrappers, study queries
src/lib/tone/     pitch detection, contour scoring and feedback
src/content/      generated characters, native tone contours, meta
public/data/      generated HSK 3.0 vocabulary bundle
public/audio/     native reference tone WAVs
public/images/    pagoda backdrop and placeholder
scripts/          content pipeline, tone-template generation, regression checks
docs/screenshots/ README images
```

## Licensing

- **Code:** MIT — see [LICENSE](./LICENSE).
- **Data:** the vocabulary, characters and example sentences are distributed under
  **CC BY-SA 4.0** (CC-CEDICT-derived material and the no7z sentence dataset). The native
  tone audio is CC BY-SA (audio-cmn / Chen Wang). If you reuse the data, keep the attribution
  in [NOTICE.md](./NOTICE.md).

## Status

Early but usable. Study, review, level filtering, shuffle, the memory test, the tone lab
(raw capture, dual pitch detection, native references) and the character browser work. It is
not production-hardened: there is no export, no accounts, no CI, and the tone thresholds still
need validation against real learners.
