# Engine authority comparison (MG-F0.2.1)

Input for [ADR-001](ADR-001-engine-authority.md). Measured on `dev` at `b2718dc4b81`
(build 0.7.5.726), 2026-12-10. Commands are in the last section so anyone can re-run them.

The legacy runtime (`src/engine`, `src/model`, `src/ui`) is not a candidate: it is the thing both
candidates replace (review §1, row 1).

## Scorecard

| Criterion | `engine/runtime` | `src/framework` |
| --- | --- | --- |
| Size | 895 JS lines in 3 files + `ops.json`, `formulas.json` | 2,874 JS lines, 155 exports |
| Test coverage | 84 tests in 5 files; 281 mechanic `cases.json` files run through it | 82 tests in 3 files (`tests/framework*.test.mjs`) |
| Gate status | Runtime tests green in `npm test` | `framework-gate.mjs`: 7 PASS, 5 FAIL, 1 NOT_RUN (BASELINE.md) |
| Portability: imports | Imports nothing from `src/` | 6 files import legacy `src/model`, `src/engine` or `src/ui` (`bridge.js`, `importer.js`, `statusSemantics.js`, …) |
| Portability: vocabulary | 6 game words in the runtime; the 49 ops are card-RPG ops (MG-F2 fixes this) | 178 game words (card, mana, stamina…); its services *are* AshenSpire rules |
| Portability: mechanics | 15 of 281 mechanics fully portable today | Not a mechanics host |
| Determinism | 0 `Math.random`, 0 clock reads, 0 DOM; seeded mulberry32 in SPEC §9 | 0 `Math.random`, 0 clock reads, 0 DOM; deterministic compiler |
| Command/emit/query fit | Native: `command`, `emit`, `query` return `{ state, events }` (SPEC §3) | None: a content compiler plus service functions called directly |
| Who uses it in the game | `src/model/mechanicsKernel.js` binds to `engine/runtime/bindings.mjs` | 43 `src/` files import it; `bridge.js` hangs it on `registries.framework` |
| Cutover state | Live as the mechanics kernel | Stalled since 2026-09-01; legacy authority still reachable |

## Reading

- **Contract fit decides it.** The epic's engine is command/emit/query over JSON state. Only
  `engine/runtime` has that shape; `src/framework` would need a new runtime built around it.
- **Portability favours `engine/runtime`.** Its weakness (card-shaped state and ops) is already
  scheduled work (MG-F1.1, MG-F2.1, MG-F2.2). The framework's weakness is that its rules are
  AshenSpire's, wired into legacy `src/`.
- **Coverage is even** (84 against 82 tests), but the runtime also runs 281 case files.
- **Determinism is even.** Both are pure today; neither reads a clock or host randomness.
- **What the framework does well is game-agnostic plumbing**: registries, the property compiler,
  validation and the known-bad corpus. Those are worth keeping, inside `engine/core`.

## Re-run

```sh
git ls-files engine/runtime src/framework | grep '\.m\?js$' | xargs wc -l
grep -cE "^\s*(test|it)\(" tests/framework*.test.mjs tests/runtime-interpreter.test.mjs \
  tests/mechanics-*.test.mjs
git grep -c "Math\.random\|Date\.now\|document\." -- engine/runtime src/framework
git grep -n "from '\.\./\(engine\|content\|model\|ui\)" -- src/framework
git ls-files engine/mechanics | grep -c cases
node tools/framework-gate.mjs
```
