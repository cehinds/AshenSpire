# MG-F13.1 One content home

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `content/source/` moves to `games/ashenspire/content/`; `content-build.mjs` takes `--game`.
- AC2 The 53 `balance*.json` files merge into module settings files validated by schema; values are identical (diff test).
- AC3 `src/content/generated/` is build output, git-ignored or `--check` guarded.

Model: Haiku. Sessions: 3–4. Switch: none (path aliases).

### Steps

1. `git mv content/source games/ashenspire/content`. Add an alias map `tools/lib/pathAliases.json`
   (`"content/source/" → "games/ashenspire/content/"`) that `content-build.mjs`, `serve.mjs` and the tests read for one release.
2. Update every reader found by `git grep -n "content/source"` (tools, tests, docs). One area per commit.
3. Balance merge: for each `balance<Name>.json`, find its module (`engine/modules/*` or game module). Move its values
   into that module's `defaults.json` under the same keys; keep `$note` per number. Write
   `tests/balance-merge-equivalence.test.mjs`: the old `balance.<name>` object equals the new
   `settings.<module>.<name>` object for every file.
4. `src/content/generated/` → build output: add it to `.gitignore` only if CI builds it; otherwise keep it with a `--check`.
5. Classify `engine/modules/*`: generic stays; game-only (`stances`, `posture`, `enemy-relics`, `enemy-visibility`,
   `reward-ranks`, …) moves to `games/ashenspire/modules/`. Check each with the separation guard.
