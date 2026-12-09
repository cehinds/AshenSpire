# Multi-game engine review: AshenSpire runtime

Branch `dev`, shallow clone, 2026-12-08. Every count below was measured on that tree.
Scope: `src/`, `engine/`, `games/ashenspire/`, `content/`. The question: what has to be adjusted, added, removed or redesigned so the same engine and Score Studio can ship more than one game, with Block Drop as the proof.

## 1. Verdict

The repo has **three engines**, and none of them is generic yet.

| Engine | Where | Size | Status |
| --- | --- | --- | --- |
| Legacy runtime | `src/engine`, `src/model`, `src/ui`, `src/content`, `src/main.js` | ~233k JS lines | Production authority. It is AshenSpire through and through. |
| Property framework | `src/framework/`, `content/framework/` | 2.9k JS lines | Replacement candidate. Cutover has not happened (`docs/framework-cutover-report.md`, gate run 2026-09-01). Partly bridged in through `registries.framework`. |
| JSON mechanics runtime | `engine/runtime`, `engine/mechanics`, `engine/modules`, `engine/contracts` | ~2.7k JS lines + ~30k JSON lines | Has the right shape: pure, JSON state, command/emit/query. Only 15 of 281 mechanics are portable. Its state model and ops are card-RPG specific. |

The `engine/` folder looks generic, and the separation guard tells it it is. But the code that actually runs the game lives in `src/`, and the guard doesn't scan `src/`. As built, the runtime cannot load Block Drop.

**Recommendation:** make `engine/runtime` the one engine. Generalize its state and ops, and move AshenSpire behavior into game modules under `games/ashenspire/`. Finish or retire the property framework; don't keep three authorities. Treat `src/` as legacy to strangle module by module, not to refactor in place.

## 2. Evidence

| Measure | Value | Source |
| --- | --- | --- |
| Runtime JS by layer | ui 97,190 · model 86,858 · engine 33,133 · content 13,327 · framework 2,868 | `wc -l` |
| Separation-guard scope | `tools/score-studio`, `engine` only. **`src/` is not scanned.** | `tools/separation-guard.json` |
| Separation baseline | 482 hits: studio 431, engine/kernel 38, engine/modules 11, engine/runtime 2 | `tests/fixtures/separation-baseline.json` |
| Separation guard on `dev` | **Failing**: 36 Studio files over baseline (17 in `workspace/character`, 9 in `studio/`, 4 in `sprites`, 4 in `inspector`, 3 in `backdrops`, 2 in `playDebug`, 2 in `kit`, 1 in `contentEditor`) | `node tools/separation-guard.mjs --check` |
| Class ids hardcoded in `src/` | reaver 91 files · starseer 83 · rogue 70 · warden 29 | `grep -rliw` |
| Mechanic portability | portable 15 · legacy 193 · data 73 (total 281; the README still says 248) | `engine/mechanics/index.json` |
| Runtime ops | 49, all domain-specific (`addFlask`, `addCinders`, `swapClass`, `shuffleDiscardIntoDraw`…). No generic primitives. | `engine/runtime/ops.json` |
| Runtime state model | Fixed: entity `hp/block/poise/sp/mp/statuses`, plus `piles: draw/hand/discard/exhaust` | `engine/runtime/SPEC.md` §1 |
| Foundation | `baselineActions: [attack, pass]`, `attackDamage: 5`, `portable: false`, `gameplayImplementation: legacy-adapter` | `engine/foundation/foundation.json` |
| Layer cycles | engine→model 425 / model→engine 22 · content→model 11 / model→content 203 · framework→ui 2 · engine→content 39 | import grep |
| Composition root | `src/main.js` 3,386 lines, 184 imports, hardwires the reward/rest/map/level-up flow | `src/main.js` |
| Monoliths (>3k lines) | `src/engine/combat.js` 5,793 · `src/ui/screens/combat.js` 4,654 · `src/main.js` 3,386 · `src/ui/screens/settings.js` 3,291 · `src/engine/actions.js` 3,016 | `wc -l` |
| Content homes | `content/source/` 182 files (50 `balance*.json`) · `games/ashenspire/packs/` · `content/framework/` · `src/content/generated/` | `ls` |
| JSON UI screens | 14 in `games/ashenspire/ui/screens/`. No `src/` code loads them; the browser renders the hand-coded `src/ui/screens/*.js` | grep |
| Nondeterminism in rules | `Math.random`: `src/engine/attributeTriggers.js:259`, `src/model/rewardRules.js:51`, `src/model/state.js:199` | grep |
| Direct `localStorage` | 27 files in `src/` | grep |

## 3. Target architecture

```
engine/                      game-agnostic, names no game (guard scope must include it)
  runtime/                   pure interpreter: command / emit / query / tick
  core/                      entities, components, scenes, time, rng, input, save, assets
  modules/<id>/              opt-in feature modules (cards, grid, physics-lite, dialogue, map…)
  contracts/                 JSON schemas for all of the above
  host/web/                  browser host: render adapter, input adapter, storage adapter, audio
games/<game>/
  game.json                  modules used, scene graph, entry scene, settings
  content/ rules/ ui/ assets/ only data; game-specific mechanics as module data
tools/score-studio/          reads engine contracts and game.json; edits any game through commands
```

Rules:
- Game rules depend only on `engine/runtime` and `engine/core`. Rendering, input and storage reach them only through host adapters.
- A game is data plus optional module code. `games/*` holds no engine logic.
- Every state change is a command. Studio, agents, tests and the game UI all use the same command bus.

## 4. Subsystem verdicts

Verdicts: **Keep** (already generic) · **Adjust** (generic idea, game-specific details) · **Redesign** (wrong shape for multiple games) · **Add** (missing) · **Remove** (retire or merge).
Priority: P0 blocks a second game · P1 needed for production grade · P2 later.

| # | Subsystem | Today | Verdict | Change | P |
| --- | --- | --- | --- | --- | --- |
| 1 | Engine authority | Legacy `src/`, `src/framework`, `engine/runtime` all claim rules | **Redesign** | One engine: `engine/runtime`. Record an owner decision on the framework: cut it over or fold its registries/compiler into `engine/core`. Strangle `src/engine` behind runtime commands. | P0 |
| 2 | Runtime state model | Fixed hp/block/poise/piles shape | **Redesign** | Generic `entities: {id: {components: {...}}}`, `scenes`, `globals`, `rng`, `time`. Combat stats become a `combat-stats` module component; piles become a `zones` module. | P0 |
| 3 | Ops vocabulary | 49 card-RPG ops | **Redesign** | Generic primitive ops (`set`, `add`, `clamp`, `push`, `remove`, `move`, `spawn`, `destroy`, `emit`, `schedule`, `random`). Today's ops become **module ops** declared by `cards`, `statuses`, etc. Keep `ops.json` per module. | P0 |
| 4 | Foundation | Hardcoded attack/pass, damage 5 | **Remove** | Delete. Turn policy and baseline actions become game settings in `game.json`. | P0 |
| 5 | Time / game loop | Turn-based only; no tick in runtime | **Add** | `tick(state, dt)` entry point with a fixed-step clock; `schedule`/timer ops. Turn-based games stay a module (`turns`) on top. Block Drop needs gravity and lock delay. | P0 |
| 6 | Spatial model | None (map is a node graph; combat uses rows) | **Add** | `grid` module (cells, collision, line clear queries) and `transform` component (x, y). Formation and rows become a grid configuration. | P0 |
| 7 | Input | 49 files bind `keydown`/`pointerdown` directly | **Redesign** | Input map in data (`game.json` → action names → commands). Host adapter turns keys/pointer/touch into actions. Agents send actions too. | P0 |
| 8 | Scene / flow | `src/main.js` hardwires title→map→combat→reward→rest | **Redesign** | Scene graph in `game.json` (scenes, transitions, entry). `main.js` becomes a ~100-line host boot. AshenSpire's run loop becomes AshenSpire data. | P0 |
| 9 | Rendering | Hand-coded DOM screens, 41 rAF loops, canvas in 5 files | **Redesign** | Render adapter contract: scene state → view. Two renderers: DOM-from-JSON-screens (cards/menus) and canvas grid/sprite (Block Drop, maps). Make the 14 JSON screens the real source, or delete them. | P0 |
| 10 | Content pipeline | 4 homes; `content/source` sits outside `games/` | **Adjust** | Move `content/source` → `games/ashenspire/content/`. One compile step per game. Merge the 50 `balance*.json` files into module settings validated by `settings.schema.json`. | P1 |
| 11 | Modules | 39 modules, all card/RPG; good `module.json` + schema pattern | **Keep / Adjust** | Keep the pattern. Each module declares components, ops, commands, queries, settings and dependencies. Mark AshenSpire-only modules (`stances`, `posture`, `enemy-relics`) as game modules under `games/ashenspire/modules/`. | P1 |
| 12 | Mechanics | 15 portable / 193 legacy | **Adjust** | Port by usage frequency. A ratchet test makes the portable count only go up. Ported mechanics sit on generic ops plus module ops. | P1 |
| 13 | Save | `src/engine/save.js` 1,515 lines, game-shaped; `localStorage` in 27 files | **Redesign** | Engine save = serialized runtime state + game id + schema version + migrations declared by the game. One storage adapter; ban direct `localStorage` with a lint rule. | P1 |
| 14 | RNG / determinism | Seeded in combat; `Math.random` in 3 rule paths | **Adjust** | All rule randomness goes through `state.rng`. Lint ban on `Math.random`/`Date.now` in `engine/` and game rules. Fix the three sites. | P1 |
| 15 | Layering | engine↔model and content↔model cycles; framework→ui | **Adjust** | Dependency rules enforced by a test: `ui → model → engine`, never the reverse. Break cycles while strangling. | P1 |
| 16 | Separation guard | Scans studio and `engine/` only; failing on `dev` | **Adjust** | Fix the 36 over-baseline files now. Add `src/engine` and `src/model` as a third scope, ratchet-only. Add class ids (`reaver`, `starseer`, `rogue`, `warden`, `herald`) to `forbiddenIds`. | P0 |
| 17 | Hardcoded classes | 4 class names across ~270 file hits | **Remove** | Class behavior becomes data on the class record; `classId === '…'` branches go away. | P1 |
| 18 | UI as JSON | Schemas + 14 screens, unused at runtime | **Redesign** | Either the browser renders them (then hand-coded screens retire screen by screen) or they get deleted. Two UI authorities means drift. | P1 |
| 19 | Build artifact | `ashen.build@1`, one file per game | **Keep** | Already per game. Add a `games/blockdrop` build to CI. | P1 |
| 20 | Unity export | `engine/export/unity` | **Keep, P2** | Leave as is. Don't extend until the runtime is generic. | P2 |
| 21 | Multiplayer module | Settings only | **Remove (park)** | Move it to the attic until there is a design. Empty modules add surface area. | P2 |
| 22 | Studio coupling | 431 separation hits; studio is card-shaped | **Redesign** | Studio reads `game.json`, module schemas and the command registry to build its panels. Card-specific panels become a `cards` module editor plugin. | P0 |
| 23 | Command contract | `ashen.commands@1`: name, kind, handler, description | **Adjust** | Add `params` schema, `result` schema, `undo` strategy, `scope` (game/studio/host), `agentSafe`. One registry for runtime, studio and host. | P0 |
| 24 | Audio / assets | Asset packs, tiers, art fallbacks; game-shaped | **Adjust** | Generic asset catalog per game (`asset-catalog.schema.json` exists). Audio module with cue ids in data. | P2 |

## 5. What to add for future games (beyond Block Drop)

| Capability | Why | Shape |
| --- | --- | --- |
| Fixed-step clock + timers | Any real-time game | `tick`, `schedule`, `cancel` ops |
| Grid and transforms | Puzzle, tactics, platformers | `grid` and `transform` modules |
| Input actions | Keyboard, touch, gamepad, agents | Data input map → command |
| Scene graph | Menus, levels, run loops | `game.json` scenes + transitions |
| Generic entity/component state | Anything that isn't a card fighter | Runtime state v2 |
| Collision queries | Block Drop lock, platformers | `grid.query.collides`, later AABB |
| Score / progression primitives | High scores, unlocks | `globals` + a `progression` module made generic |
| Headless runner | Agents, CI, replays | `node engine/host/headless.mjs run <game> <script.json>` |
| Replay | Bugs, balance, agent proof | Seed + command log → same state hash |
| Game template | Speed up the next game | `games/_template/` with an empty `game.json`, plus `npm run new-game <id>` |

## 6. What to remove or retire

- `engine/foundation/foundation.json`: hardcoded combat baseline.
- Whichever of `src/framework` and `engine/runtime` loses the authority decision.
- The JSON UI screens, or the hand-coded screens: keep one.
- `multiplayer` module stub.
- `content/source` as a top-level folder (moves under the game).
- Stale counts in `engine/mechanics/README.md` (248 vs 281). Better: generate the counts.
- `classId === '…'` branches.

## 7. Sequence

1. **Stop the drift (P0, small).** Fix the failing separation guard. Widen it to `src/engine` and `src/model` as a ratchet. Ban `Math.random`/`localStorage` outside adapters (ratchet). Record the engine-authority decision.
2. **Runtime v2 (P0).** Generic state, primitive ops, `tick`, module-declared ops and components. Keep v1 card state as the `cards` + `combat-stats` modules so the existing 15 portable mechanics still pass.
3. **Host split (P0).** Headless host + web host with input, render, storage and audio adapters. `main.js` shrinks to boot.
4. **Command contract v2 (P0).** Params, results, undo, scope. One registry. Headless runner.
5. **Proof game 1: Pong or Brick Break (P0).** Smallest real-time game. Exercises tick, input, transform, scene, render adapter.
6. **Proof game 2: Block Drop (P0).** Adds grid, collision, line-clear, scoring, levels. Built by an agent through commands only.
7. **Studio generalization (P0/P1).** Panels come from module schemas; Block Drop is editable in Studio.
8. **Strangle AshenSpire (P1).** Port mechanics by usage and move screens to the render adapter, behind the parity tests. Retire `src/` pieces as their port lands.

Steps 1–6 can ship without touching AshenSpire's gameplay. AshenSpire keeps running on legacy until step 8 ports each piece.

## 8. Owner decisions needed

1. Engine authority: `engine/runtime` (recommended) or `src/framework`?
2. UI authority: render the JSON screens, or drop them?
3. Real-time support: fixed-step tick in the core runtime (recommended), or a separate real-time runtime?
4. Is the first proof game Pong/Brick Break, or straight to Block Drop?
5. May `src/` enter the separation guard now as a ratchet baseline?

## 9. Not verified here

- The full test suite was not run (1,877 test files). Behavior claims come from code and docs, not test results.
- Runtime behavior was not exercised in a browser.
- The clone is shallow, so there is no history-based evidence on why the tools in `tools/attic/` failed.
