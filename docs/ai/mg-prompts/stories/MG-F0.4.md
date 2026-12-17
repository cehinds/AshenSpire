# MG-F0.4 Baseline inspection

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `docs/architecture/BASELINE.md` records: the `npm run test:all` result (pass/fail per file), the Studio workflow browser tests, the framework gate, the literal ratchet totals, Studio coverage vs floor, separation totals, CI job list and runtime, and the open SS-00N PRs.
- AC2 Any failing test is fixed or quarantined with an owner and a reason; `npm test` is green.
- AC3 An AshenSpire parity suite exists: at least 5 recorded runs (one per class), each with seed + inputs → final state hash, replayed in CI.
- AC4 A save corpus of at least 10 real saves (desktop, mobile, desktop app), anonymized, lives in `tests/fixtures/saves/`.

Model: Haiku for runs; Sonnet to write parity recordings. Sessions: 3–5. Switch: none.

### Goal

Measured starting numbers, a green `npm test`, recorded AshenSpire parity runs, and a save corpus.

### Steps

1. Run each command and paste the summary line (pass/fail counts or totals) into
   `docs/architecture/BASELINE.md`, one table row per command:

   | Command | What to record |
   | --- | --- |
   | `npm run test:all` | pass/fail per file (failures only, in a list) |
   | `npm run test:studio:workflows` | pass/fail |
   | `npm run test:studio:dock-workflow` | pass/fail |
   | `node tools/framework-gate.mjs` | each gate's status |
   | `node tools/score-studio-literal-baseline.mjs` | total and top 20 files |
   | `node tools/studio-coverage.mjs --check` | coverage vs floor |
   | `node tools/separation-guard.mjs --check` | files over baseline |
   | `ls .github/workflows` + read each `on:` and `jobs:` | job names and triggers |
   | `gh pr list --state open` | open PRs touching `tools/score-studio` |

2. For each failing test: fix it if the fix is under ~20 lines and obvious; otherwise add it to
   `tests/quarantine.json` as `{ file, reason, owner: "cehinds", since }` and make the runner skip it.
   Check `tests/run-node.mjs` for an existing skip list first; reuse it if there is one.

3. **Parity recordings**: one per class (read class ids from `content/source/classes.json`).

   ```js
   // tools/mg/recordParity.mjs
   for (const classId of readClassIds())
   {
       const seed = parityConfig.seeds[classId];
       const run = runHeadlessFight(
           classId,
           seed,
           parityConfig.inputScript,
       );

       writeParityFixture(
           classId,
           {
               seed,
               inputs: run.inputs,
               finalStateHash: hashState(run.finalState),
           },
       );
   }
   ```

   Find the headless combat entry used by `tools/runsim.mjs` (it runs full runs headless) and reuse it.
   Fixtures go in `tests/fixtures/parity/<classId>.json`.
   The test `tests/mg-parity.test.mjs` replays each fixture and compares hashes.

4. **Save corpus**: ask the owner (in `NOW.md` → Questions) to export saves from desktop, mobile and the
   desktop app. Write `tools/mg/anonymizeSave.mjs` that strips names and free text. Store the results in
   `tests/fixtures/saves/`.

### Acceptance commands

```
npm test
node --test tests/mg-parity.test.mjs
```

### Traps

- `npm run test:all` is slow. Run it once; record; don't rerun to "check".
- Hashing: use canonical JSON (sorted keys) + sha256, per `engine/contracts/game-profile.json`.
