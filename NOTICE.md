# Data attribution

## HSK 3.0 vocabulary

`public/data/hsk.json` is generated from the level 1 and level 2 lists in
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

Regenerate with `npm run build:content`. Source files are cached in `.cache/`
(gitignored); delete the relevant folder to re-download.

## Pitch detection

Tone analysis uses [pitchy](https://github.com/ianprime0509/pitchy) (MIT), which
implements the McLeod pitch method. It runs entirely in the browser.
