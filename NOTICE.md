# Data attribution

## HSK 3.0 vocabulary

`public/data/hsk.json` is generated from the HSK level 1–6 lists in
[drkameleon/complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary)
at commit `7ac65bf1a6387d35f1ade478906172a19311c7f9`.

- The HSK 3.0 word list originates from the PRC Ministry of Education's
  *Chinese Proficiency Grading Standards for International Chinese Language
  Education* (GF0025-2021).
- The repository is MIT licensed and derives definitions from
  [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict), which is
  licensed CC BY-SA 4.0.

## Example sentences

Example sentences, their pinyin and English translations come from
[no7z/hsk-sentences-audio](https://github.com/no7z/hsk-sentences-audio) at commit
`593509c64a8a052f9f30538ca4c4f5b3a2cef281`.

- Dataset licence: **CC BY-SA 4.0**. Per-word glosses and pinyin contain
  CC-CEDICT-derived content.
- The audio files are not bundled; the app ships text only.
- Because the vocabulary bundle now includes this material, the generated
  `public/data/hsk.json` is distributed under **CC BY-SA 4.0**. The application
  code is separate from that data licence.

## Official HSK pinyin and part of speech

CC-CEDICT often lists a surname or abbreviation before the everyday reading
(`比` = `Bǐ` "Belgium" before `bǐ` "to compare"). To avoid teaching the wrong
sense, the pipeline matches each entry against the pinyin and part of speech from
the HSK website data compiled in
[ivankra/hsk30](https://github.com/ivankra/hsk30) at commit
`4ff9e3915ce87baaecd7ebe263085573a4ea3192` (MIT).

Regenerate with `npm run build:content`; source files are cached in `.cache/`
(gitignored).

## Character index

`src/content/characters.json` is generated from the official HSK 3.0 character list for
levels 1–6 (1,800 characters) in
[ivankra/hsk30](https://github.com/ivankra/hsk30) at commit
`4ff9e3915ce87baaecd7ebe263085573a4ea3192` (MIT). Pinyin and English glosses come from
[CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict), which is licensed
**CC BY-SA 4.0**; the generated character file inherits that data licence.

## Tone reference audio and contours

`public/audio/tones/tone1.wav` … `tone4.wav` are derived from the
[audio-cmn](https://github.com/hugolpz/audio-cmn) syllable recordings (`cmn-ma1` …
`cmn-ma4`), spoken by Chen Wang and licensed **CC BY-SA**. They were converted from
the 64 kbps MP3s to mono WAV and peak-normalised.

`src/content/tone-templates.json` is generated from those recordings with
`scripts/extract-tone-templates.py` (requires `praat-parselmouth`). The stored
contours are scaled toward a practical practice range; the app draws them as a
tolerance band rather than a precise ideal line.

## Pitch detection

Tone analysis uses [pitchy](https://github.com/ianprime0509/pitchy) (MIT), which
implements the McLeod pitch method. It runs entirely in the browser.
