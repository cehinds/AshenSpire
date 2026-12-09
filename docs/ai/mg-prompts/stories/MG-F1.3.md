# MG-F1.3 Generated counts

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 The counts block is generated from `index.json`; `--check` fails CI on drift.

Model: Haiku. Sessions: 1. Switch: none.

### Steps

1. Write `tools/mechanics-readme-counts.mjs`: read `engine/mechanics/index.json`, count by
   `portability` (`portable`, `legacy`, `data`; today 15 / 193 / 73 of 281), and rewrite the block between
   `<!-- counts:start -->` and `<!-- counts:end -->` in `engine/mechanics/README.md`.
2. Put the markers around the counts sentence in the README.
3. `--check` exits 1 if the block would change. Add it to `npm test`.

### Acceptance

```
node tools/mechanics-readme-counts.mjs --check
```
