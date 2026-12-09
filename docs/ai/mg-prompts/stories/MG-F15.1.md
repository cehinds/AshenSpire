# MG-F15.1 Contract and build versioning

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Every `engine/contracts/*.schema.json` carries semver in `$id` (e.g. `ashen.commands@2`); a breaking change needs a major bump plus an upgrader.
- AC2 `game.json` pins the engine contract range it supports; the build fails on a mismatch.
- AC3 Game build versions use the repo's 4-part scheme (`MAJOR.MINOR.PATCH.BUILD`); BUILD bumps automatically in CI (`buildordinal.json`).
- AC4 `CHANGELOG.md` gets a per-game section generated from commits that touch `games/<id>/`.

Model: Haiku. Sessions: 2. Switch: none.

### Steps

1. Every `engine/contracts/*.schema.json` `$id` gets `@<major>` (already true for commands). List the others and fix them.
2. `game.json` → `"engine": ">=2 <3"` (major range of the runtime ABI). `tools/build-game.mjs` fails on a mismatch.
3. Write `tools/contract-diff.mjs`: compare each schema with `origin/dev`. A removed property, a new
   `required`, or a narrowed type without a major bump fails.
4. Extend the build-ordinal step (`buildordinal.json`) to per-game builds: `games/<id>/build.summary.json`
   carries `MAJOR.MINOR.PATCH.BUILD`.

### Acceptance

```
node tools/contract-diff.mjs --check
node --test tests/build-game.test.mjs
```
