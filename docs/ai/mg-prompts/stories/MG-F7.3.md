# MG-F7.3 Replay

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Every host records `{ game, buildHash, seed, steps[] }`.
- AC2 `headless.mjs replay <file>` reproduces the final hash.
- AC3 CI replays one fixture per game.

Model: Haiku. Sessions: 1–2. Switch: none.

### Steps

1. Recorder: wrap the bus so every dispatched step is appended to `recording.steps` with the same shape as a script.
   Recording = `{ game, buildHash, seed, steps, finalHash }`. `finalHash` is `HashState` of the state at
   the moment the recording is saved or exported.
2. `headless.mjs replay <file>`: run the steps; compare the final hash with `recording.finalHash`; exit 1 on mismatch.
3. Web host: a debug-menu item "Save replay" downloads the recording (wire it in MG-F7.2).
4. Fixtures: `tests/replays/<game>/*.json`. `tests/replays.test.mjs` replays all of them.

### Acceptance

```
node --test tests/replays.test.mjs
```
