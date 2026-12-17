# MG prompt pack review (2026-12-08)

Checked the 43 prompts in `mg-prompts.zip` against `origin/dev` at `d53d11b909a`.
Every cited path, npm script, count and line number was checked.

**Status:** every item below is fixed in the pack, the epic and the session prompt in the PR that added
this file. Two notes on how:

- B1: the epic, the review and the session prompt now live in `docs/architecture/` and `docs/ai/`.
  The proposed `CODE-STYLE.md` was never written, so F0.6 now reads the epic's *Code structure and style*.
- B2: the README now lists stories in the epic's "Start here" order (F0.7 first). That matches the
  session prompt's rule for the time before `mg-next` exists.
- B8: the proof games are renamed `Brick Break` (`games/brickbreak`) and `Block Drop` (`games/blockdrop`).
  The mechanics are unchanged; "SRS" is gone from the spec.
- Also found while fixing: `tools/linkcheck.mjs` checks JS imports, not markdown links (F15.2 now adds
  a doc-link test). `separation-guard --check` already fails on `dev`, so `_COMMON` says to compare the
  FAIL list before and after until F0.1 lands.
- The epic and the review keep their 2026-12-08 measurements (for example 36 guard files) as a dated
  record. The story prompts carry the re-measured numbers.

## Blockers: fix before handing any prompt to a session

| # | Where | Problem | Fix |
| --- | --- | --- | --- |
| B1 | README, F0.2, F0.6, F0.7 | Inputs the pack depends on are not in the repo: `docs/architecture/epic-mg.json`, `docs/ai/MG-SESSION-PROMPT.md`, `multi-game-engine-review.md`, `docs/architecture/CODE-STYLE.proposed.md`, and the pack itself (`docs/ai/mg-prompts/`). | Commit the epic, the review, the session prompt, the proposed style and the pack in one docs PR first. |
| B2 | README | It says to run `node tools/mg-next.mjs` to pick the next slice, but F0.7 creates that tool. | Say "until F0.7 merges, take stories in table order". |
| B3 | `_COMMON` Repo | Gives `C:\repos\AshenSpire` as the working path. The main checkout is read-only. | Work in a worktree from `origin/dev`. |
| B4 | `_COMMON` Never | "Never merge to dev; open a PR only if the prompt says so." No prompt says so. CLAUDE.md requires the session to open the PR, merge it into `dev` on green, then promote `dev` to `review`. | Replace with the CLAUDE.md pipeline rule, and link CONTRIBUTING *A pull request is not done…*. |
| B5 | `_COMMON` | Doesn't mention the CHANGELOG receipt, `buildordinal.json` or the rule against committing built HTML. `receipts.yml` fails every PR that has no receipt. | Add one line linking CONTRIBUTING's receipt steps. |
| B6 | `_COMMON`; F12.2, F13.1, F12.1 | Content and value changes (class record properties, balance moves, mechanic data) must go through Score Studio with `studio-edit` / `studio-extend`. The pack never mentions them. | Add the rule to `_COMMON` and name both skills in those three stories. |
| B7 | `_COMMON`; F5.1, F6.2, F7.2, F11.x, F14.1 | Visible changes need sandbox QA (`npm run qa:sandbox`) plus screenshots at 1280x800 and 390x844 before the PR. Not mentioned. | Add to `_COMMON`. |
| B8 | F9.1, F10.1 | "Breakout" and "Tetris" are other companies' trademarks. F10.1 specifies a faithful Tetris clone (7 tetrominoes, SRS, hold, next). I won't build a recreation of a named game. | Make them original genre games with their own names, for example `brick-break` and `block-drop`. Keep the generic mechanics and drop "SRS" and "Tetris" from the spec. |

## Wrong facts (the prompt would mislead the session)

| Story | Prompt says | Repo says |
| --- | --- | --- |
| F0.1 | 36 Studio files over baseline; 1 in `contentEditor` | 52 files fail; 11 in `contentEditor` (`contentApi.json`, enemies*, formKit). |
| F0.1 | Add new `GET /api/game/content/<kind>` routes | `serve.mjs` already has the `/__content/` API (`contentApi.json`: file, list, check, …). Extend it. A second API family duplicates it. The same applies to F11.1 `/api/game/list`. |
| F0.1 | Add class ids to `forbiddenIds.sources` | Already there (`content/source/classes.json`). AC3 only needs the new scopes. |
| F0.1 | (not mentioned) | `allowedAdapters` lists `games/ashenspire/studio/adapter.js`, which doesn't exist. The new seam should use that slot or remove it. |
| F0.3 | `rewardRules.js:51`: add an `rng` param | It already takes `rng` and falls back to `Math.random`. The fix is to make `rng` required. `attributeTriggers.js:259` is the same pattern (`ctx.rng` with a fallback). |
| F1.1 | AC1 `rng: {seed, cursor}` | Design example has `rng: {seed}`. Pick one. |
| F1.1 | AC3: validate state in dev/test | No step implements or tests it. |
| F1.1 | Returned API at `evaluator.mjs` 320–345 | No `calculate,` there; createRuntime starts at line 73 (487 lines). Say "the object `createRuntime` returns". |
| F1.3 | Count `index.json` by `status` | The field is `portability`. Real counts: 15 portable / 193 legacy / 73 data (281). The README says 248 (8/165/75), so it has already drifted. |
| F12.1 | Set `"status": "portable"` | The field is `"portability"` (mechanics README step 1). |
| F1.2, F2.2 | Create `combat-stats`, `zones`, `flasks` modules | `engine/modules/stats` already exists. Check for overlap before adding `combat-stats`. |
| F6.1 | Acceptance `node --test engine/scenes` | No step creates `engine/scenes/`. |
| F8.2 | AC3 `bus.mjs` | F8.1 names it `bus.js`. |
| F11.3 | `npm run studio:text-dump` | The script is `npm run text-dump`. |
| F12.3 | Moves 10 named framework files; "43 tests" | `src/framework` has 19 files plus `data/` and `presentation/`. The prompt omits `candidate`, `confirmationRule`, `deckComposition`, `importer`, `optionDecision`, `statusSemantics`, `termOverlay` and both folders. `framework.test.mjs` has 80 `test(` calls. |
| F13.1 | 50 `balance*.json` | 53. |
| F14.1 | Two ACs labelled AC1; the second deletes what the first renders | Label the second as the "JSON screens dropped" branch. |
| F7.4 | Bind to 127.0.0.1, check Host header | `serve.mjs` already checks loopback and Host on its write routes. Make step 4 "audit and fill gaps". |

Checked and correct: 49 ops, 0 core-op name collisions, 49 keydown/pointerdown files, 27 localStorage
files, `main.js` 3,386 lines, the file sizes in F13.2, 21 files over 1,500 lines, `state.js:199`,
`rewardRules.js:51`, and every existing tool and script the prompts run (`studio-coverage`,
`framework-gate`, `separation:register`, `code:check`, `validate:ui`, `test:studio:*`).

## Smaller points

- Ordering: F0.3 and F0.5 run `tests/mg-parity.test.mjs` from F0.4, so F0.4 must merge first. The table order does that; `mg-queue` `depends_on` must encode it too.
- F9.1 sets `"engine": ">=2 <3"` before F15.1 defines the range. Move the range into F6.1's `game.schema.json`.
- F7.1 acceptance needs `tests/replays/ashenspire/one-card.json`. Name it as a step output.
- F0.6 "Extract a helper only when reused or > 40 lines" in `_COMMON` is weaker than the owner's "No repetition" rule. Use the CLAUDE.md wording.
- `_COMMON` commit format "past-tense verb …" doesn't match the repo's `type(scope): …` subjects. Check CONTRIBUTING *Commits & PRs* and use that.
