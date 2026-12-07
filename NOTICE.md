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

Regenerate with `npm run build:content`. The source files are cached in
`.cache/hsk/` (gitignored); delete that folder to re-download.

## Pitch detection

Tone analysis uses [pitchy](https://github.com/ianprime0509/pitchy) (MIT), which
implements the McLeod pitch method. It runs entirely in the browser.
