# EPIC MG: Multi-game engine and agent-driven Score Studio

Status: proposed · Owner: cehinds · Drafted 2026-12-08 from the `dev` review (`multi-game-engine-review.md`)
Format follows `docs/score-studio/stories/SS-00N`. IDs: feature `MG-Fn`, story `MG-Fn.m`, task `MG-Fn.m.k`.

## BLUF

The runtime can't host a second game yet. Three engines compete, the real engine code in `src/` is AshenSpire-only, and the guard meant to stop that doesn't scan `src/`. Fix the guardrails, generalize `engine/runtime`, put hosts and one command bus around it, prove it with Brick Break and then an agent-built Block Drop, and port AshenSpire last.

What needs to change, and why. Tags are `[priority · milestone · size]`; sizes are defined in "Sizing" below.

**M0: stop drift and measure (do first)**
- [P0·M0·M] Fix the failing separation guard: `dev` is red, with 36 Studio files over baseline (17 in `workspace/character`) because they import game content directly.
- [P0·M0·S] Extend the guard to `src/engine` and `src/model`: the real engine code is unguarded.
- [P0·M0·S] Ban `Math.random`, `Date.now` and `localStorage` in rules code: replays and headless runs must be exact.
- [P0·M0·M] Record a green test and guard baseline: ratchets are meaningless without a known start.
- [P0·M0·S] Choose one engine, one UI authority and one time model (ADRs): three engines compete for the rules today.
- [P0·M0·M] Put every refactor behind a per-module config switch with legacy defaults: the game and Studio must keep working while parts are rebuilt.
- [P0·M0·S] Write your code preferences into `CODE-STYLE.md` and lint them: agents must write code you can read.
- [P0·M0·M] Add session tools (`mg-next`, `mg-done`, `mg-clean`) and a 40-line rolling handoff: each budget-limited session starts cheap, cleans up after itself, and leaves the next one ready.

**M1: generic core**
- [P0·M1·L] Make runtime state generic (entities + components): today it is fixed to hp, block, poise and card piles.
- [P0·M1·L] Replace the 49 game ops with generic primitive ops; the game ops move into modules: the engine vocabulary should name no game.
- [P0·M1·M] Add a fixed-step `tick` and timers: real-time games (Block Drop gravity) are impossible today.
- [P0·M1·M] Add `grid` and `transform` modules: there is no spatial model for puzzle, tactics or action games.

**M2: hosts and commands**
- [P0·M2·M] Map input to actions in data: 49 files bind keys directly, and agents can't send input.
- [P0·M2·L] Declare scenes in `game.json` and reduce `src/main.js` to boot: it is 3,386 lines with 184 imports and hardwires AshenSpire's loop.
- [P0·M2·L] Split hosts (web + headless) with render, storage and audio adapters: rules must run without a browser.
- [P0·M2·M] Add replay (seed + command log → state hash): agent runs and bugs must be reproducible.
- [P0·M2·L] Upgrade the command contract to v2 (params, result, undo, scope) in one registry: agents need to call and discover actions safely.
- [P0·M2·S] Add an agent skill for headless commands: agents currently click through Studio in a browser.
- [P1·M2·S] Lock down agent and Studio write paths (localhost only, `agentSafe`, path allowlist): agent control must not mean arbitrary file writes.

**M3: proof games**
- [P0·M3·S] Add a game template + `new-game` script: every new game should start from the same base.
- [P0·M3·M] Build Brick Break as pure data: proves the core with the smallest real-time game.
- [P0·M3·L] Have an agent build Block Drop through commands only: proves full agent control.

**M4: Studio for any game**
- [P0·M4·L] Generate Studio panels from module schemas: Studio is card-shaped (431 game hits).
- [P0·M4·L] Move card editors into a `cards` module plugin: Studio core must name no game.
- [P1·M4·M] Deduplicate Studio dialogs, menus, lists and forms: the same patterns are rewritten per tab.

**M5: AshenSpire on the engine**
- [P1·M5·XL→split] Port AshenSpire mechanics by usage, 10 per PR: only 15 of 281 are portable.
- [P1·M5·L] Remove `classId === '…'` branches: about 270 file hits make adding a class require code.
- [P1·M5·M] Fold `src/framework` into `engine/core`: its cutover has stalled since 2026-09-01.
- [P1·M5·M] Move `content/source` under `games/ashenspire/` and merge the 50 `balance*.json` files into module settings: a game should be one schema'd folder.
- [P1·M5·M] Break the layer cycles (engine↔model, content↔model, framework→ui): dependencies must point one way.
- [P1·M5·L] Split the 21 `src/` files over 1,500 lines (`combat.js` is 5,793): too big to review or test.
- [P1·M5·L] Move to save v2 with per-game migrations: old saves must load on the generic state.
- [P1·M5·XL→split] Converge on one UI authority: 14 JSON screens exist but the browser renders hand-coded screens.

**Cross-cutting**
- [P1·M2·M] Version engine contracts and game builds, with automated bumps: several games share one engine, so breaking changes must show.
- [P1·M3·M] Write an engine guide and a game-authoring guide: humans and agents need one entry point.
- [P2·M5·S] Delete `engine/foundation/foundation.json`: it hardcodes attack/pass and damage 5.
- [P2·M5·S] Park the `multiplayer` module: an empty module stub adds surface area for nothing.
- [P2·M1·S] Generate the docs' counts: the mechanics README says 248, the index has 281.

**Start here (in this order):** MG-F0.7 session tools → MG-F0.6 style → MG-F0.4 baseline → MG-F0.1 guard → MG-F0.3 purity → MG-F0.5 switches → MG-F0.2 ADRs → MG-F1.1 state schema.

The rest of this document is the detail: features, stories, tasks, ratchets and risks, then what still needs inspection.

## Goal

One engine that runs any game package under `games/`, driven by one command bus that the game UI, Score Studio, AI agents and tests all share. Professional grade: stable, fully tested, deployable, no hacks.

## Proof

An AI agent builds `games/blockdrop/` from an empty template with Studio commands only, headless. The game plays in the browser, and its replay test passes in CI. AshenSpire behaves exactly as before throughout.

## Personas

| Persona | Needs |
| --- | --- |
| Designer (owner) | Make and tune games in Studio without touching code |
| AI agent | Call every action and read every piece of state as JSON, headless, deterministic |
| Player | Same game, same saves, no regressions |
| Engine developer | Clear layers, one authority, guards that catch drift |
| CI | Fast headless checks, replays, ratchets |

## Epic definition of done

- [ ] One rules authority: `engine/runtime` (or the recorded alternative from MG-F0.2)
- [ ] Separation guard covers `engine/`, `tools/score-studio`, `src/engine`, `src/model`; Studio and `engine/` at 0 hits
- [ ] Runtime state v2 + primitive ops + `tick` shipped; all v1 portable mechanics still pass
- [ ] Web and headless hosts; `src/main.js` ≤ 150 lines
- [ ] Command contract v2: every Studio and game action registered, 100% command-layer test coverage
- [ ] Brick Break and Block Drop playable; Block Drop was built by an agent through commands; replay tests green in CI
- [ ] Studio edits Block Drop and AshenSpire through panels built from module schemas
- [ ] AshenSpire parity suite green at every merge; save files from before the epic still load
- [ ] No `Math.random`, `Date.now` or direct `localStorage` in rules code (lint-enforced)
- [ ] Contracts and game builds versioned; engine and authoring guides published
- [ ] Agent and Studio writes are allowlisted, localhost only; commands not marked `agentSafe` need confirmation

## Milestones

| M | Features | Exit gate |
| --- | --- | --- |
| MG-M0 Stop drift | F0 | Session tools live; guard green and widened; ADRs recorded; switch system live; style rules enforced |
| MG-M1 Generic core | F1, F2, F3, F4 | Runtime v2 runs both card fixtures and a grid fixture headless |
| MG-M2 Hosts and commands | F5, F6, F7, F8, F15.1 | Headless runner executes a command script; web host boots AshenSpire through the scene graph |
| MG-M3 Proof games | F9, F10, F15.2 | Brick Break playable; agent-built Block Drop passes CI replay |
| MG-M4 Studio for any game | F11 | Studio opens and edits Block Drop and AshenSpire |
| MG-M5 AshenSpire on the engine | F12, F13, F14 | Mechanics ratchet ≥ 80% portable; legacy authority unreachable for ported areas |

```mermaid
graph LR
  F0 --> F1 --> F2 --> F3
  F1 --> F4
  F2 --> F8
  F3 --> F5
  F1 --> F6
  F6 --> F7
  F8 --> F7
  F5 --> F9
  F4 --> F9
  F7 --> F9 --> F10
  F8 --> F11
  F10 --> F11
  F2 --> F12
  F7 --> F13
  F12 --> F14
  F13 --> F14
  F8 --> F15
  F9 --> F15
```

## Sizing

Sizes are agent-session effort, not calendar time. **S** ≤ 1 session · **M** 2–4 · **L** 5–10 · **XL** > 10, which must be split before work starts.

## Backlog

Lanes can run in parallel once their dependencies are met. **A** engine core · **B** hosts and commands · **C** Studio · **D** AshenSpire port · **X** cross-cutting.

| Story | Title | P | Size | Depends on | Lane |
| --- | --- | --- | --- | --- | --- |
| MG-F0.4 | Baseline inspection | P0 | M | — | X |
| MG-F0.1 | Separation guard covers the real engine | P0 | M | F0.4 | X |
| MG-F0.3 | Rules-purity lint | P0 | S | F0.4 | X |
| MG-F0.2 | Authority ADRs | P0 | S | F0.4 | X |
| MG-F0.5 | Switch infrastructure | P0 | M | F0.4 | X |
| MG-F0.6 | Code style update | P0 | S | — | X |
| MG-F0.7 | Session tooling | P0 | M | — | X |
| MG-F1.1 | Generic state shape | P0 | L | F0.2, F0.5, F0.6 | A |
| MG-F1.2 | v1 compatibility through modules | P0 | M | F1.1 | A |
| MG-F1.3 | Generated counts | P2 | S | — | X |
| MG-F2.1 | Primitive op set | P0 | M | F1.1 | A |
| MG-F2.2 | Module-declared ops | P0 | L | F2.1, F1.2 | A |
| MG-F3.1 | Fixed-step tick | P0 | M | F2.1 | A |
| MG-F4.1 | Grid module | P0 | M | F2.1 | A |
| MG-F4.2 | Transform module | P0 | M | F3.1 | A |
| MG-F8.1 | Schema'd commands | P0 | M | F2.1 | B |
| MG-F8.2 | One registry, discoverable | P0 | M | F8.1 | B |
| MG-F7.1 | Headless host | P0 | M | F8.1, F3.1 | B |
| MG-F7.3 | Replay | P0 | M | F7.1 | B |
| MG-F5.1 | Input map as data | P0 | M | F7.1 | B |
| MG-F6.1 | Scenes as data | P0 | M | F2.1 | B |
| MG-F7.2 | Web host adapters | P0 | L | F6.1, F5.1 | B |
| MG-F7.4 | Secure write paths | P1 | M | F8.1 | B |
| MG-F8.3 | Agent skill | P0 | S | F7.1, F8.2 | B |
| MG-F15.1 | Contract and build versioning | P1 | M | F8.1 | X |
| MG-F9.1 | Brick Break as pure data | P0 | M | F4.1, F4.2, F5.1, F7.2, F7.3 | A |
| MG-F15.2 | Engine and game-authoring guides | P1 | M | F9.1 | X |
| MG-F10.1 | Agent-built Block Drop | P0 | L | F9.1, F8.3 | A |
| MG-F6.2 | Thin web boot | P0 | L | F6.1, F7.2 | D |
| MG-F11.1 | Studio panels from schemas | P0 | L | F8.2, F9.1 | C |
| MG-F11.2 | Card editor as module plugin | P0 | L | F11.1 | C |
| MG-F11.3 | Studio redundancy pass | P1 | M | F11.2 | C |
| MG-F12.1 | Port mechanics by usage | P1 | XL→batches of M | F2.2, F7.3 | D |
| MG-F12.2 | Remove hardcoded classes | P1 | L | F12.1 (first batch) | D |
| MG-F12.3 | Fold the framework | P1 | M | F0.2, F1.1 | D |
| MG-F13.1 | One content home | P1 | M | F0.4 | D |
| MG-F13.2 | Layer cycles and monoliths | P1 | L | F0.4 | D |
| MG-F13.3 | Save v2 | P1 | L | F1.2, F7.2 | D |
| MG-F14.1 | One UI authority | P1 | XL→per screen M | F0.2, F7.2 | D |
| MG-F14.2 | Remove dead weight | P2 | S | F3.1 | X |

Critical path: F0.4 → F0.5 → F1.1 → F2.1 → F3.1 → F4.2 → F9.1 → F10.1. Lane D (MG-F13.1, F13.2) can start right after M0, because it changes structure without changing behavior.

## Working agreements

**Definition of ready (per story):** the story has acceptance criteria, its dependencies are merged, it touches at most one lane, it is sized S/M/L (no XL), the tests it needs exist or are tasks in the story, and its row in the rollout table names a switch (or `none`) and a rollback.

**Definition of done (per story):**
- Every acceptance criterion has evidence: a test name, a command output or a replay hash.
- `npm test` and every guard is green. Ratchets only go down; no `--allow-raise`.
- The AshenSpire parity suite (MG-F0.4) is green with the story's switch both **on** and **off**.
- The game and Studio both start and work on `dev` after merge (smoke test: boot, open a card, edit, save, play one fight).
- Generated docs are refreshed (`--check` green). Changed contracts get a version bump (MG-F15.1).
- One logical unit per commit: `type(scope): imperative subject` (CONTRIBUTING *Commits & PRs*).
- The branch follows `feature/*` → `dev`; nothing goes to `test`, `release` or `main` from a story.

**Non-functional requirements (apply to every story):**

| Area | Requirement |
| --- | --- |
| Determinism | The same build, seed and inputs give the same state hash on every host |
| Performance | Combat frame budget and load times stay within `docs/MOBILE-PERFORMANCE.md`; schema validation runs only in dev/test builds |
| Compatibility | Saves from before the epic load; the AshenSpire parity suite stays green |
| Security | Writes go through the localhost server only, inside an allowlisted path set; agent commands not marked `agentSafe` need confirmation |
| Accessibility | JSON-rendered screens keep the accessible-name, contrast and focus checks the hand-coded screens pass |
| Data-driven | No new tunables in code; the literal ratchets do not rise |
| Observability | Every command produces an event-log entry with id, params hash and result status |

**Agent execution prompt (template for each story):**

```text
Implement EPIC MG story <ID>: <title>.
Work in a git worktree cut from origin/dev (the main checkout is read-only); branch feature/mg-<id>-<slug>.
Read CLAUDE.md, CONTRIBUTING.md, DEVELOPER.md, CODE-STYLE.md, this epic, and the ADRs it names.
Scope: only the tasks listed under <ID>. Acceptance: the AC list under <ID>. Done: the epic's definition of done.
Tests first for any behavior you touch. Ratchets only go down. Keep unrelated work intact.
Report: an evidence table (AC → test/command/hash), guard deltas, files changed, and any new generic gap (file it as a new story; don't build it).
Open the PR into dev, merge it on green and promote dev to review (CLAUDE.md). Never touch test, release or main.
```

## Modular delivery: the tool keeps working at every step

Every story ships on its own and leaves the game and Score Studio usable. Nothing waits for a "big switch-over" day.

### Rules

1. **Old and new run side by side.** New code lands next to the old path, never in place of it.
2. **A config switch picks the path.** It is per module, not one global flag.
3. **Switch defaults by environment.** These use the existing layered-settings pattern (`appsettings.<env>.json`; objects merge key by key):
   - `local` and `dev`: new path on, so it gets used daily.
   - `test`: new path on, with parity checks running.
   - `release` and `main`: old path until parity passes, then new.
4. **Parity decides.** The same seed and inputs must give the same state hash on both paths before the default flips.
5. **The old path is deleted in its own small PR** once the new default has run one full release cycle with no rollback.
6. **Rollback is a config edit,** never a revert of code.
7. **Studio never breaks mid-step.** Studio calls the command bus through one adapter (`tools/score-studio/engineAdapter.js`). The adapter routes each command to the old or new handler by switch.
8. **One module per PR.** A PR touches one module (or one Studio panel) plus its tests and switch.

### Where switches live

| Scope | File | Example |
| --- | --- | --- |
| Engine/game behavior | `games/<id>/switches.json` + `switches.<env>.json` | `"runtime.combat": "legacy"` |
| Studio panels and routes | `tools/score-studio/appsettings*.json` → `implementations` | `"panels.cards": "plugin"` |
| Host features | `engine/host/web/hostsettings*.json` | `"input": "actionMap"` |

All three files are schema-validated. An unknown switch key or value fails at load; nothing silently falls back. Studio shows active switches in the Debug menu, so you always know which path you're on.

### Rollout per story

| Story | Switch key | Usable during the work | Rollback |
| --- | --- | --- | --- |
| F0.1, F0.3 | none (guards only) | Everything; guards add CI checks only | Revert the CI step |
| F0.2, F0.4, F0.6, F0.7 | none (docs, tests, lint, tools) | Everything | n/a |
| F0.5 | creates the switch system | Everything; first switches default to legacy | Delete a switch file → legacy defaults |
| F1.1, F1.2 | `runtime.state`: `v1` \| `v2` | Game runs v1; the v2 adapter is exercised by tests | Set `v1` |
| F2.1, F2.2 | `runtime.ops.<module>`: `legacy` \| `module` | Each module flips on its own | Set `legacy` for that module |
| F3.1 | `runtime.time`: `turns` \| `tick` | Turn games unaffected; only `tick` games use it | n/a (additive) |
| F4.1, F4.2 | none (new modules) | Additive; AshenSpire doesn't load them | n/a |
| F5.1 | `host.input`: `listeners` \| `actionMap` | Old listeners stay until a screen moves | Set `listeners` |
| F6.1 | `runtime.flow`: `main` \| `scenes` | `main.js` flow stays the default until parity | Set `main` |
| F6.2 | per group: `boot.<group>`: `main` \| `scene` | One group moves at a time | Set that group to `main` |
| F7.1, F7.3 | none (new tools) | Additive | n/a |
| F7.2 | `host.render.<screen>`, `host.storage` | One screen or store at a time | Per-key revert |
| F7.4 | `security.writeAllowlist`: `warn` \| `enforce` | `warn` logs first, then `enforce` | Set `warn` |
| F8.1, F8.2 | `commands.contract`: `v1` \| `v2` | The upgrader keeps v1 registries loading | Set `v1` |
| F8.3 | none (skill) | Additive | n/a |
| F9.1, F10.1 | none (new games) | Additive; AshenSpire untouched | n/a |
| F11.1 | `panels.<module>`: `legacy` \| `schema` | Each panel flips on its own; legacy panels stay | Per-panel revert |
| F11.2 | `panels.cards`: `builtin` \| `plugin` | Plugin loads beside the builtin until parity | Set `builtin` |
| F11.3 | none (refactor behind same UI) | Behavior unchanged, proven by the Studio workflow tests | Revert PR |
| F12.1 | `runtime.mechanic.<id>`: `legacy` \| `portable` | Each mechanic flips on its own | Per-mechanic revert |
| F12.2 | `rules.class.<id>`: `code` \| `data` | One class at a time | Per-class revert |
| F12.3 | `framework.source`: `src` \| `engineCore` | Bridge reads either | Set `src` |
| F13.1 | none (`git mv` + path aliases) | Old paths resolve through aliases for one release | Remove the alias |
| F13.2 | none (structure-only splits) | Same exports, same behavior | Revert PR |
| F13.3 | `save.format`: `v1` \| `v2` | v2 writes keep a v1 backup until a release passes | Set `v1`; backups restore |
| F14.1 | `host.render.<screen>`: `dom` \| `json` | One screen at a time | Per-screen revert |
| F1.3, F14.2, F15.x | none | Additive or deletions after parity | Revert PR |

## Working on a daily token budget

The epic runs as many small sessions, each of which fits in a day's budget. Each session moves one slice forward, leaves the codebase a little cleaner, and writes down exactly where it stopped. Nothing depends on remembering a long conversation.

### Units of work

| Unit | Size | Rule |
| --- | --- | --- |
| **Slice** | One session | Usually one task (MG-Fn.m.k). Ends with a green commit, its evidence and a handoff. |
| **Story** | Several slices | Done when all its slices are done and its AC have evidence. |
| **Maintenance session** | One session | Every 5th session. No new features: cleanup, legacy deletion, re-baseline. |

If a slice turns out bigger than one session, the session stops at its last green commit and splits the rest into new slices in the queue. It never pushes past budget.

### The session loop

| Step | Budget share | What happens |
| --- | --- | --- |
| 1. Orient | ≤ 10% | Read `NOW.md` (the handoff) and run `node tools/mg-next.mjs`. Do not re-read the epic. |
| 2. Build | ~ 55% | Do the slice: tests first, smallest change, behind its switch. Commit when green. |
| 3. Verify | ~ 15% | Run the targeted tests (`node --test <module>`), the guards and the parity run for this switch. Full suite runs in CI, not in the session. |
| 4. Clean | ~ 10% | Run `node tools/mg-clean.mjs` and apply the safe items. Lower one ratchet by at least 1 in a file you already touched. |
| 5. Hand off | ≤ 10% | Overwrite `NOW.md`, then run `node tools/mg-done.mjs <slice> --evidence …` (it refuses a stale `NOW.md`); commit. |

**Stop rule:** at about 80% of the session budget, stop at the last green commit, skip to step 5, and write what's left as the next slice. Work in progress is safe to leave because it sits behind a switch that defaults to legacy.

### Files that carry state between sessions

| File | Holds | Growth control |
| --- | --- | --- |
| `docs/architecture/epic-mg.json` | The backlog (static plan) | Changes only when stories are added or split |
| `docs/architecture/mg-queue.json` | Status per slice: `ready`, `doing`, `done`, `blocked`, plus evidence and switch state | One entry per slice; `done` entries keep only id, commit and evidence |
| `docs/ai/session-continuations/mg/NOW.md` | The handoff: current slice, last commit, next step, open questions | **Overwritten** each session, ≤ 40 lines; history lives in git |
| `docs/architecture/BASELINE.md` | Guard and ratchet numbers | Regenerated in maintenance sessions |

### Session tools (story MG-F0.7)

- `tools/mg-next.mjs` prints the next ready slice and the path of its prompt (`docs/ai/mg-prompts/stories/<story>.md`). It shows the task text, its AC, its switch, the files to open (with line ranges from `code-index.json` and grep), and the exact test commands. It picks by: unblocked → critical path → cleanup debt older than 5 sessions → smallest.
- `tools/mg-done.mjs <slice>` marks a slice done with its evidence and updates the queue. It refreshes ratchet baselines (lower only) and checks that `NOW.md` was rewritten.
- `tools/mg-clean.mjs` is a dry run by default; `--apply` does only the safe classes below.

### What cleans itself, and how

| Class | Examples | Action |
| --- | --- | --- |
| Session scratch | `tmp/`, `.studio-temp/*.draft.json` older than 7 days, QA screenshots, `dist/build/*` leftovers | Deleted by `--apply` (all are git-ignored) |
| Worktrees and branches | Clean worktrees whose branch is merged into `origin/dev` | Removed per the `CLAUDE.md` rule (`git worktree remove`, `git branch -d`, never `-D`) |
| Unknown untracked files | Anything not git-ignored and not created by this session | **Never deleted.** Listed in `NOW.md`; moved to `_to_delete/` only if you approve |
| Legacy paths | A switch whose new default has held for one release with no rollback | Queued as a cleanup slice: delete the old path, the switch key and its tests |
| Dead code | Exports with no readers (code-quality `legacy-public.json`), unreferenced tools | Queued as a cleanup slice; tools go to `tools/attic/` per its README |
| Doc drift | Stale counts, broken links | Fixed by regenerating (`--check` tools), never by hand |
| Ratchets | Separation, literals, purity, layer, size | Each slice lowers one by ≥ 1 in files it touched; maintenance re-baselines |

Cleanup found mid-slice that won't fit becomes a queued slice with lane `cleanup`. It never takes over the current slice.

### Token-saving rules

- **Read narrowly.** Open only the files `mg-next` lists, by line range. Never read a file over 400 lines whole; use `code-index.json` and grep first.
- **Don't re-derive.** `NOW.md` and the queue are the memory; the epic is read only when splitting a new story.
- **Route by model** (as in `CLAUDE.md`): Haiku for searches, test runs and cleanup; Sonnet for coding a slice; Opus only to split a story into slices and to review P0 or risky diffs. Routine slices skip the Opus review.
- **Test narrowly in-session.** Module tests, guards and one parity run. CI runs the full suite on push.
- **No screenshots** unless the slice changes UI.
- **Batch independent tool calls** in one step.

### Pace

Rough estimate: 122 tasks become about 150–170 slices including cleanup and maintenance. At 1 session a day that is about 6–8 months; at 3 a day, about 2–3 months. M0 (about 15 slices) gives the biggest early payoff: guards, switches, style rules and the session tools themselves.

### Daily session prompt

The short prompt to paste each day is in `docs/ai/MG-SESSION-PROMPT.md`.

### Story prompts

Every story has its own prompt in `docs/ai/mg-prompts/stories/<story>.md`. Shared rules are in `docs/ai/mg-prompts/_COMMON.md`, and the index is `docs/ai/mg-prompts/README.md`. Each prompt has a decided design, exact paths, numbered steps, pseudocode in the house style, acceptance commands and named traps, so Haiku can follow it. Prompts that need judgment name a stronger model.

## Modularity design

The refactor is organized so that each piece can be built, tested, switched and removed alone.

### Module contract

Every engine module, game module and Studio plugin implements the same interface. It is declared once as a JSDoc `@interface` and checked by `tools/code-quality`:

| Member | Holds |
| --- | --- |
| `Id` | Stable module id, e.g. `grid` |
| `Requires` | Ids of the modules it depends on |
| `Settings` | Path to `settings.schema.json` + `defaults.json` |
| `Components` | Component schemas it adds to entities |
| `Ops` | Ops it adds (core-op steps or legacy binding) |
| `Commands` | Commands it registers (contract v2) |
| `Queries` | Read-only queries |
| `Install` | Called once when a game loads the module |
| `Studio` | Optional: panels, previews and plugin entry |

### Folder layout per module

```
engine/modules/grid/
    module.json             manifest: id, requires, version
    settings.schema.json    what can be tuned
    defaults.json           default values
    grid.js                 the module object (implements the contract)
    gridQueries.js          pure read helpers
    gridOps.js              ops and their steps
    grid.test.mjs           unit cases
    cases.json              behavior examples (runtime cases)
    guide.md                3–6 lines: what it does, how to use it
```

Game modules use the same layout under `games/<id>/modules/`. Studio plugins live in `tools/score-studio/plugins/<module>/` with the same `module.json`.

### Dependency rules (enforced by `tests/layering.test.mjs`)

- `engine/runtime` depends on nothing but `engine/contracts`.
- `engine/modules/*` depend on `engine/runtime` and on the modules named in `Requires`, nothing else.
- `games/<id>/` depends on engine modules through `game.json` only, never by import path.
- `engine/host/*` depends on `engine/runtime` and adapters; rules code never imports a host.
- Studio depends on the command bus and module schemas, never on a module's internals.
- No cycles: a cycle fails CI.

### Why this is modular

- A module can be added, switched or deleted by editing `game.json` or a switch file.
- Studio finds new modules from their manifests, so it needs no new code for them.
- Tests run per module (`node --test engine/modules/grid`) in seconds.
- Agents can work on two modules in parallel without touching the same files.

## Code structure and style

These are your stated preferences (2026-12-08), added on top of `CODE-STYLE.md` and `docs/ai/CLEAN-CODE-PROMPT.md`. The proposed `CODE-STYLE.md` update ships with this epic.

| Topic | Rule |
| --- | --- |
| Reading order | A function reads top to bottom like a story. Steps are sections separated by blank lines. |
| When to extract | Extract a helper when the code is **reused**, or when the function passes **~40 lines**. Don't extract a one-use 5-line step just to name it. |
| Names | Descriptive method and variable names carry the meaning. No single letters; no `data`, `item`, `tmp`. |
| Comments | Only a short *why*, only when the code can't say it. No *what* comments, no history. |
| Doc comments | Every exported function and every helper gets a JSDoc block (the JS equivalent of C# `/// <summary>`): summary line, `@param`, `@returns`. |
| Module shape | A module exports one object that implements a JSDoc `@interface` (`Install`, `Commands`, `Queries`, …). |
| Branching | Rule cases go in JSON tables; code looks them up. No `switch` or `if/else if` chains over game cases. Guard clauses only for real preconditions. |
| State | Rules return new state and never mutate their input. Inside one function, copying once and editing the local copy is fine if that reads more clearly. |
| Layout | 4-space indent, Allman braces, every block braced, one statement per line, one argument per line for calls with 2+ arguments, trailing commas, ≤ 100 characters per line. |
| File order | Imports, constants, private helpers, exports. |

Why "return new state": `engine/runtime/SPEC.md` already requires it ("the input is never changed"). It makes undo, replay and agent runs exact. And a function can't change state behind the reader's back, which helps code read like a story.

---

## MG-F0 Guardrails and authority · P0 · M0

Stop new coupling before generalizing. Record the decisions every later feature depends on.

### MG-F0.4 Baseline inspection

As an engine developer, I want measured starting numbers and a green parity suite before any change, so that every ratchet and estimate rests on facts.

Acceptance
- AC1 `docs/architecture/BASELINE.md` records: the `npm run test:all` result (pass/fail per file), the Studio workflow browser tests, the framework gate, the literal ratchet totals, Studio coverage vs floor, separation totals, CI job list and runtime, and the open SS-00N PRs.
- AC2 Any failing test is fixed or quarantined with an owner and a reason; `npm test` is green.
- AC3 An AshenSpire parity suite exists: at least 5 recorded runs (one per class), each with seed + inputs → final state hash, replayed in CI.
- AC4 A save corpus of at least 10 real saves (desktop, mobile, desktop app), anonymized, lives in `tests/fixtures/saves/`.

Tasks
- MG-F0.4.1 Run inspection items I1, I2, I3, I10, I12, I13 and I14; write BASELINE.md.
- MG-F0.4.2 Fix or quarantine the failures.
- MG-F0.4.3 Record parity runs with the current runtime (`tools/runsim.mjs`, or a browser recording for UI flows).
- MG-F0.4.4 Collect and anonymize the saves.

### MG-F0.5 Switch infrastructure

As the owner, I want every refactor behind a per-module config switch, so that I keep using the game and Studio while parts are rebuilt.

Acceptance
- AC1 `engine/contracts/switches.schema.json` defines switch keys and allowed values; unknown keys or values fail at load.
- AC2 `games/<id>/switches.json` + `switches.<env>.json` merge with the same rule as `tools/score-studio/appsettings*.json` (objects key by key, arrays replaced).
- AC3 Studio gets an `implementations` block in `appsettings*.json`; its Debug menu lists every active switch and its value.
- AC4 `tools/score-studio/engineAdapter.js` is the one place Studio calls the engine; it routes by switch.
- AC5 The parity runner (MG-F0.4) takes `--switch key=value` and compares both paths' state hashes.
- AC6 A test proves flipping any switch to its legacy value restores today's behavior.

Tasks
- MG-F0.5.1 Write the schema and the loader, reusing the appsettings merge code.
- MG-F0.5.2 Add the Studio `implementations` block and the Debug menu listing.
- MG-F0.5.3 Create `engineAdapter.js`; route Studio's current engine calls through it, with no behavior change.
- MG-F0.5.4 Add `--switch` to the parity runner; run both values in CI for every switch whose default differs between envs.

### MG-F0.6 Code style update

As the owner, I want my code preferences written down and enforced, so that every agent writes code I can read.

Acceptance
- AC1 `CODE-STYLE.md` includes the "Code structure and style" rules from this epic; its example uses 4-space indent.
- AC2 `tools/code-quality` checks JSDoc presence on exported functions and helpers in enrolled files.
- AC3 `tools/code-quality` checks the module `@interface` for files under `engine/modules/` and `tools/score-studio/plugins/`.
- AC4 Every new file from this epic is enrolled in `policy.json` (formatter + style).

Tasks
- MG-F0.6.1 Merge the proposed `CODE-STYLE.md`.
- MG-F0.6.2 Add the JSDoc and interface checks to `tools/code-quality/style-rules.json` with cases in `style-cases.json`.
- MG-F0.6.3 Add an enrollment rule: new files under `engine/`, `games/*/modules/` and Studio plugins are enrolled automatically.

### MG-F0.7 Session tooling

As the owner with a daily token limit, I want each session to start in seconds, do one slice, clean up after itself and hand off, so that the codebase improves a little every day without me re-explaining context.

Acceptance
- AC1 `node tools/mg-next.mjs` prints one ready slice with its AC, switch, files (with line ranges) and test commands in ≤ 60 lines.
- AC2 `node tools/mg-done.mjs <slice> --evidence <text>` updates `mg-queue.json`, refuses to run if `NOW.md` wasn't rewritten, and only ever lowers ratchet baselines.
- AC3 `node tools/mg-clean.mjs` lists the cleanup classes; `--apply` deletes only session scratch and merged clean worktrees and branches; unknown untracked files are never deleted.
- AC4 Every 5th session `mg-next` returns a maintenance session instead of a feature slice.
- AC5 `NOW.md` stays ≤ 40 lines (checked by `mg-done`).
- AC6 Tests cover each tool, including the never-delete rule for untracked files.

Tasks
- MG-F0.7.1 Generate `mg-queue.json` from `epic-mg.json` (one slice per task to start).
- MG-F0.7.2 Write `mg-next.mjs` (picking order: unblocked → critical path → old cleanup debt → smallest).
- MG-F0.7.3 Write `mg-done.mjs` with the evidence and handoff checks.
- MG-F0.7.4 Write `mg-clean.mjs` with dry-run default and class-based `--apply`.
- MG-F0.7.5 Add `docs/ai/MG-SESSION-PROMPT.md` and a `NOW.md` template.

### MG-F0.1 Separation guard covers the real engine

As an engine developer, I want the separation guard to scan the code that actually runs rules, so that game coupling can only shrink.

Acceptance
- AC1 `node tools/separation-guard.mjs --check` passes on `dev`.
- AC2 Scopes include `src/engine` and `src/model`, each with a recorded shrink-only baseline.
- AC3 `forbiddenIds` includes the class ids `reaver`, `starseer`, `rogue`, `warden`, `herald`; the baseline records current hits.
- AC4 Studio and `engine/` scopes report totals at or below baseline; all 36 over-baseline files are fixed.

Tasks
- MG-F0.1.1 Add a game-content seam (`tools/score-studio/studio/gameSource.js`, served by `tools/serve.mjs` → `/api/game`), so Studio loads game data by kind instead of importing `content/`, `src/` or `games/` paths.
- MG-F0.1.1b Move the 36 over-baseline files (17 in `workspace/character`, 9 in `studio/`, 4 in `sprites`, 4 in `inspector`, 3 in `backdrops`, 2 in `playDebug`, 2 in `kit`, 1 in `contentEditor`) onto the seam, one folder per commit.
- MG-F0.1.2 Add `src-engine` and `src-model` scopes to `tools/separation-guard.json`; run `npm run separation:register`.
- MG-F0.1.3 Add the class ids to `forbiddenIds`; re-register the baseline.
- MG-F0.1.4 Add a CI step that fails on any raise; forbid `--allow-raise` in CI.
- MG-F0.1.5 Document the scopes in `tools/README.md`.

### MG-F0.2 Engine authority decision

As the owner, I want one recorded rules authority, so that work stops landing in three engines.

Acceptance
- AC1 An ADR, `docs/architecture/ADR-001-engine-authority.md`, picks `engine/runtime` or `src/framework` and gives the reasons.
- AC2 The ADR says what happens to the loser: fold it in, attic it, or delete it, with a date.
- AC3 `docs/framework-cutover-report.md` links to the ADR.

Tasks
- MG-F0.2.1 Compare: test coverage, portability, determinism, and fit with the command/emit/query contract.
- MG-F0.2.2 Write ADR-001 (recommended: `engine/runtime`; fold the `src/framework` registries and compiler into `engine/core`).
- MG-F0.2.3 Write ADR-002 UI authority (JSON screens rendered, or JSON screens removed).
- MG-F0.2.4 Write ADR-003 time model (fixed-step `tick` in the core runtime).

### MG-F0.3 Rules-purity lint

As an engine developer, I want lint to block nondeterminism and storage access in rules code, so that replays and headless runs are exact.

Acceptance
- AC1 A lint rule fails on `Math.random`, `Date.now`, `performance.now`, `localStorage` and `sessionStorage` in `engine/` and in any file under a separation scope, except files listed as adapters.
- AC2 It starts as a ratchet baseline for `src/`; `engine/` starts at 0.
- AC3 The three rule-path `Math.random` sites are fixed: `src/engine/attributeTriggers.js:259`, `src/model/rewardRules.js:51`, `src/model/state.js:199`.

Tasks
- MG-F0.3.1 Add `tools/rules-purity.mjs` with `--check` and `--write` (same pattern as `separation-guard.mjs`).
- MG-F0.3.2 Route the three sites through the seeded rng or an id generator passed in.
- MG-F0.3.3 Add a test `tests/rules-purity.test.mjs`; wire it into `npm test`.

---

## MG-F1 Runtime state v2 · P0 · M1

Replace the fixed card-fighter state with generic entities and components.

### MG-F1.1 Generic state shape

As an engine developer, I want state built from entities, components, globals, scenes, time and rng, so that any game fits without engine changes.

Acceptance
- AC1 `engine/contracts/runtime-state.schema.json` defines `{ version: 2, entities: {id: {components: {}}}, globals: {}, scene: {id, stack}, time: {tick, dtMs}, rng: {seed, cursor}, mechanics: {} }`.
- AC2 Component shapes are declared by modules (`module.json` → `components`), not by the engine.
- AC3 Every runtime call validates state in dev/test mode and skips validation in production builds.

Tasks
- MG-F1.1.1 Write the schema and a component-declaration section in `engine/contracts/mechanic.schema.json` / the module schema.
- MG-F1.1.2 Update `engine/runtime/interpreter.mjs` and `evaluator.mjs` to resolve paths through components (`$entity.self.combat.hp`).
- MG-F1.1.3 Rewrite `engine/runtime/SPEC.md` §1–§3 for v2.
- MG-F1.1.4 Add a state hash (canonical JSON + sha256, per `game-profile.json`) used by replays.

### MG-F1.2 v1 compatibility through modules

As a player, I want AshenSpire to behave the same, so that the generalization costs me nothing.

Acceptance
- AC1 The `combat-stats` module declares `hp/maxHp/block/poise/poiseMax/sp/mp/statuses`; the `zones` module declares `draw/hand/discard/exhaust`.
- AC2 A v1→v2 state adapter passes every existing case in `engine/mechanics/**/cases.json`.
- AC3 `tests/mechanics-runtime.test.mjs` is green with no case edits.

Tasks
- MG-F1.2.1 Create `engine/modules/combat-stats/` and `engine/modules/zones/` (module.json, settings.schema.json, defaults.json, guide.md).
- MG-F1.2.2 Write `engine/runtime/adapters/v1State.mjs` (v1 ⇄ v2), with round-trip tests.
- MG-F1.2.3 Run all cases through the adapter; fix the interpreter until green.

### MG-F1.3 Generated counts and docs

As an engine developer, I want mechanic counts generated, so that docs can't go stale (README says 248; index has 281).

Acceptance
- AC1 The counts block is generated from `index.json`; `--check` fails CI on drift.

Tasks
- MG-F1.3.1 Generate the counts block in `engine/mechanics/README.md` from `index.json`; add a `--check`.

---

## MG-F2 Primitive ops and module ops · P0 · M1

### MG-F2.1 Primitive op set

As a designer, I want a small set of generic ops, so that new mechanics need data, not engine code.

Acceptance
- AC1 Core ops in `engine/runtime/ops.json`: `set, add, sub, mul, clamp, push, insert, remove, move, spawn, destroy, emit, schedule, cancel, random, setScene, pushScene, popScene`.
- AC2 Each op has a schema, is `portable: true`, and has ≥ 3 interpreter cases.
- AC3 No core op names a game concept.

Tasks
- MG-F2.1.1 Define the op schemas; implement them in `interpreter.mjs`.
- MG-F2.1.2 Write cases under `engine/runtime/cases/`.
- MG-F2.1.3 Add a guard test: core op names must not appear in `separation-guard` forbidden lists or module vocabularies.

### MG-F2.2 Module-declared ops

As an engine developer, I want game-specific ops to live in their module, so that the engine vocabulary stays generic.

Acceptance
- AC1 `module.json` can declare `ops` (name, params schema, steps written in core ops, or `legacy` binding).
- AC2 The 49 current ops move to their owning modules (`cards`, `statuses`, `resources`, `stances`, `posture`, `rewards`, …), with names unchanged for compatibility.
- AC3 Loading a game loads only the ops of its declared modules.

Tasks
- MG-F2.2.1 Extend the module schema with `ops`.
- MG-F2.2.2 Map each of the 49 ops to a module; move each definition.
- MG-F2.2.3 Re-express ops as core-op steps where possible; mark the rest `legacy` with file and symbol.
- MG-F2.2.4 Ratchet test: count of `legacy` ops only goes down.

---

## MG-F3 Time and scheduling · P0 · M1

### MG-F3.1 Fixed-step tick

As a designer of a real-time game, I want the engine to advance time in fixed steps, so that gravity, timers and animation are deterministic.

Acceptance
- AC1 `tick(state, steps)` advances `time.tick`; `dtMs` comes from game settings.
- AC2 Handlers can subscribe with `on: "tick"` and `on: "timer.<id>"`.
- AC3 The same seed and inputs give the same state hash after N ticks.
- AC4 Turn-based games never call `tick`; the `turns` module provides turn flow.

Tasks
- MG-F3.1.1 Add a `tick` entry point to `interpreter.mjs` and the SPEC.
- MG-F3.1.2 Implement the `schedule`/`cancel` ops with a timer queue in state.
- MG-F3.1.3 Extract a `turns` module from the current turn policy (`engine/foundation` → `turns` settings).
- MG-F3.1.4 Add a determinism test: 10,000 ticks with fixed inputs, hash compared against a fixture.

---

## MG-F4 Spatial modules · P0 · M1

### MG-F4.1 Grid module

As a designer, I want a grid with cells, occupancy and line queries, so that puzzle and tactics games are data.

Acceptance
- AC1 The `grid` module declares the `grid` global (w, h, cells) and the `cell` component.
- AC2 Ops: `grid.place`, `grid.clearCell`, `grid.clearRows`, `grid.shiftDown`. Queries: `grid.collides(shape, x, y)`, `grid.fullRows()`, `grid.at(x, y)`, `grid.count(value)`.
- AC3 Shapes are data (cell offsets plus rotations).
- AC4 ≥ 20 cases, including wall and floor collision, rotation at the edges, and multi-line clears.

Tasks
- MG-F4.1.1 Create `engine/modules/grid/` with schema, defaults and ops.
- MG-F4.1.2 Implement the queries as pure functions in `engine/runtime/modules/grid.mjs`.
- MG-F4.1.3 Write the cases.

### MG-F4.2 Transform module

As a designer, I want position and velocity components, so that Brick Break-style games work.

Acceptance
- AC1 `transform` (x, y, rot) and `body` (vx, vy, w, h) components; an AABB overlap query; a `physics-lite` step on tick.
- AC2 Map formation and combat rows can be described as grid or transform configuration (designed; port happens in F12).

Tasks
- MG-F4.2.1 Create `engine/modules/transform/` and `engine/modules/physics-lite/`.
- MG-F4.2.2 Write cases for overlap, bounce and wall clamp.

---

## MG-F5 Input actions · P0 · M2

### MG-F5.1 Input map as data

As a player, I want keys, touch and gamepad to map to named actions, so that controls are configurable and the same everywhere.

As an AI agent, I want to send the same named actions, so that I can play and test without a device.

Acceptance
- AC1 `game.json` → `input: { actions: { moveLeft: { keys: [...], touch: ..., command: "..." } } }` validated by `engine/contracts/input.schema.json`.
- AC2 The web host adapter converts device events to actions; the headless host takes them from scripts.
- AC3 Rebinding is a settings command and persists through the storage adapter.
- AC4 The input ratchet counts direct `keydown`/`pointerdown` listeners in `src/`; it only goes down (49 files today).

Tasks
- MG-F5.1.1 Write `input.schema.json`.
- MG-F5.1.2 Write `engine/host/web/input.mjs` (keyboard, pointer, touch, gamepad → action queue).
- MG-F5.1.3 Move AshenSpire key bindings (`src/ui/screens/controls.js`) into `games/ashenspire/game.json`.
- MG-F5.1.4 Add the input ratchet to `tools/rules-purity.mjs` or a sibling tool.

---

## MG-F6 Scene graph and host boot · P0 · M2

### MG-F6.1 Scenes as data

As a designer, I want scenes and transitions declared in `game.json`, so that flow changes need no code.

Acceptance
- AC1 `game.json` → `scenes: { id: { modules, view, onEnter, onExit, transitions } }`, plus `entry`.
- AC2 The runtime ops `setScene`, `pushScene` and `popScene` drive it; a transition is a command.
- AC3 AshenSpire's title → map → combat → reward → rest loop is expressed as data and matches today's flow (parity test).

Tasks
- MG-F6.1.1 Write `engine/contracts/game.schema.json` (modules, scenes, input, settings, assets, saves).
- MG-F6.1.2 Write the AshenSpire scene graph by reading the flow in `src/main.js`.
- MG-F6.1.3 Add a parity test: scripted run through each transition, compared with the legacy flow.

### MG-F6.2 Thin web boot

As an engine developer, I want `src/main.js` reduced to host boot, so that the composition root is not the game.

Acceptance
- AC1 `src/main.js` ≤ 150 lines: load the game build, create the host, enter the entry scene.
- AC2 The 184 imports move behind scene views and module hooks.

Tasks
- MG-F6.2.1 Group `main.js` responsibilities (boot art, rewards, rest, level-up, settings, receipts) by scene.
- MG-F6.2.2 Move each group into a scene view module under `games/ashenspire/views/` or a legacy bridge.
- MG-F6.2.3 Remove the moved code from `main.js`, one group per commit, with the parity test green each time.

---

## MG-F7 Hosts, adapters and replay · P0 · M2

### MG-F7.1 Headless host

As an AI agent, I want to run any game headless from a script, so that I can build, test and play without a browser.

Acceptance
- AC1 `node engine/host/headless.mjs run <game> <script.json> [--seed N] [--out state.json]`.
- AC2 The script is a list of `{ command | action | tick }` steps; output is the final state, the event log and the state hash.
- AC3 Exit code is non-zero when any step fails validation.

Tasks
- MG-F7.1.1 Write `engine/host/headless.mjs` and `engine/contracts/script.schema.json`.
- MG-F7.1.2 Add an `npm run game -- <args>` script.
- MG-F7.1.3 Write tests running AshenSpire combat fixtures headless.

### MG-F7.2 Web host adapters

As an engine developer, I want rendering, storage and audio behind adapters, so that rules never touch the DOM or the browser.

Acceptance
- AC1 Adapter contracts: `render(viewModel)`, `storage.get/set/list/remove`, `audio.play(cueId)`.
- AC2 The storage ratchet counts direct `localStorage` use in `src/`; it only goes down (27 files today).
- AC3 Two renderers exist: DOM (JSON screens per ADR-002) and canvas (grid/sprite).

Tasks
- MG-F7.2.1 Write `engine/host/web/{render-dom,render-canvas,storage,audio}.mjs`.
- MG-F7.2.2 Wrap the existing AshenSpire storage keys behind the storage adapter, with namespaces per game.
- MG-F7.2.3 Add the storage ratchet.

### MG-F7.3 Replay

As a developer, I want seed + command log → identical state hash, so that bugs and agent runs can be reproduced.

Acceptance
- AC1 Every host records `{ game, buildHash, seed, steps[] }`.
- AC2 `headless.mjs replay <file>` reproduces the final hash.
- AC3 CI replays one fixture per game.

Tasks
- MG-F7.3.1 Add a recorder to both hosts.
- MG-F7.3.2 Add the replay command and fixtures under `tests/replays/<game>/`.

### MG-F7.4 Secure write paths

As the owner, I want agent and Studio writes limited to known paths on localhost, so that full agent control can't damage the repo or the machine.

Acceptance
- AC1 Every write route in `tools/serve.mjs` and `tools/studio-deploy-routes.mjs` binds to 127.0.0.1 only and checks a path allowlist that comes from `game.json` plus the Studio config.
- AC2 Commands not marked `agentSafe` (deploy, git, delete, publish) need explicit confirmation in the headless runner (`--confirm <id>`).
- AC3 Tests cover path traversal, symlinks, absolute paths and non-local requests.
- AC4 Git calls keep `execFile` argument arrays (as in `studio-git.mjs`); no shell strings.

Tasks
- MG-F7.4.1 Audit the write routes; list every path they can reach.
- MG-F7.4.2 Add a shared `assertWritable(path)` helper with allowlist tests.
- MG-F7.4.3 Add confirmation gating to the command bus for commands not marked `agentSafe`.

---

## MG-F8 Command contract v2 · P0 · M2

### MG-F8.1 Schema'd commands

As an AI agent, I want every command to declare its params, result, undo and scope, so that I can call it safely without reading code.

Acceptance
- AC1 `ashen.commands@2`: `{ id, scope: game|studio|host, params (JSON schema), result (JSON schema), undo: inverse|snapshot|none, agentSafe, description, examples[] }`.
- AC2 `ashen.commands@1` registries load through an upgrader.
- AC3 Calls are validated against `params`; results are validated in dev/test.

Tasks
- MG-F8.1.1 Write `engine/contracts/commands.schema.json` v2 and the upgrader.
- MG-F8.1.2 Write `engine/commands/bus.mjs`: register, dispatch, validate, undo stack, event log.
- MG-F8.1.3 Port `engine/ui/commands.json` and the Studio `*Commands.json` / `*Actions.json` registries to v2.

### MG-F8.2 One registry, discoverable

As an AI agent, I want to list commands and queries with their schemas, so that I can plan without guessing.

Acceptance
- AC1 Built-in commands `system.listCommands`, `system.describe(id)`, `system.listQueries`, `system.getState(path)`.
- AC2 A generated `docs/reference/COMMANDS.md`, with a CI `--check`.
- AC3 100% test coverage on `bus.mjs`.

Tasks
- MG-F8.2.1 Implement the introspection commands.
- MG-F8.2.2 Write `tools/commands-doc.mjs` (`--write`/`--check`).
- MG-F8.2.3 Add coverage gating for `engine/commands/`.

### MG-F8.3 Agent skill

As an AI agent, I want a skill describing the headless command workflow, so that I don't fall back to browser clicks.

Acceptance
- AC1 A fresh agent session, given only the skill, lists the commands, runs a script headless and replays it, with no browser.
- AC2 `studio-edit` sends agents to commands first and to the UI only for visual checks.

Tasks
- MG-F8.3.1 Add `.claude/skills/engine-command/SKILL.md` (headless runner, introspection, scripts, replay).
- MG-F8.3.2 Update `studio-edit` and `studio-extend` to prefer commands over UI paths.

---

## MG-F9 Proof game 1: Brick Break · P0 · M3

### MG-F9.1 Brick Break as pure data

As the owner, I want a small real-time game made only of data and generic modules, so that the core is proven before Block Drop.

Acceptance
- AC1 `games/brickbreak/` contains only JSON (game.json, content, ui, assets), no JS.
- AC2 Modules: `transform`, `physics-lite`, `grid` (bricks), `score`, `lives`.
- AC3 Playable in the web host; a headless replay test is green in CI.
- AC4 Separation guard: zero `brickbreak` hits in `engine/`.

Tasks
- MG-F9.1.1 Create `games/_template/` and `npm run new-game <id>` (`tools/new-game.mjs`).
- MG-F9.1.2 Author Brick Break through headless commands, saving the script as a fixture.
- MG-F9.1.3 Add a build in `tools/build-game.mjs` for `brickbreak`; add it to CI.
- MG-F9.1.4 Add generic `score` and `lives` modules (globals plus ops).

---

## MG-F10 Proof game 2: agent-built Block Drop · P0 · M3

### MG-F10.1 Block Drop built by an agent

As the owner, I want to ask an agent "build me Block Drop" and get a playable game with no help from me, so that agent control is proven.

Acceptance
- AC1 Starting from `npm run new-game blockdrop`, the agent uses only `engine-command` / Studio commands. The transcript is saved as `tests/replays/blockdrop/build-script.json`.
- AC2 Features: the 7 tetrominoes with rotation data with wall kicks, gravity per level, soft and hard drop, lock delay, line clear (1–4), score, level, next preview, hold, game over, restart.
- AC3 All numbers (gravity curve, lock delay, scores, sizes, colors) live in JSON settings.
- AC4 Replaying the build script on a clean template reproduces the build hash; the play replay is green.
- AC5 Playable on keyboard and touch through the input map.

Tasks
- MG-F10.1.1 Write the acceptance spec `docs/games/blockdrop-spec.md` (the target for the agent, not a solution).
- MG-F10.1.2 Fill any missing generic capability found during the run (each gets its own story; no Block Drop-only engine code).
- MG-F10.1.3 Add a CI job: rebuild from the script, then replay play fixtures.
- MG-F10.1.4 Write a retrospective: every command the agent lacked, and how it was added.

---

## MG-F11 Studio for any game · P0/P1 · M4

### MG-F11.1 Panels from schemas

As a designer, I want Studio panels generated from module settings and component schemas, so that a new game is editable without new Studio code.

Acceptance
- AC1 Studio loads `games/<id>/game.json`, lists modules, and renders settings and content forms from `settings.schema.json` / component schemas.
- AC2 Field labels, groups, order and widgets come from schema annotations (`x-studio`), not code.
- AC3 Block Drop and Brick Break open and save in Studio; AshenSpire keeps all current panels.

Tasks
- MG-F11.1.1 Define `x-studio` annotations in `engine/contracts/`.
- MG-F11.1.2 Build a generic schema form renderer in `tools/score-studio/studio/workspace/schemaForm/`.
- MG-F11.1.3 Add a game picker plus per-game project files (`score-studio-projects.mjs`).
- MG-F11.1.4 Add a coverage rule: every module setting has a Studio surface (`studio-coverage.mjs`).

### MG-F11.2 Card editor becomes a module plugin

As an engine developer, I want card-specific Studio code behind the `cards` module, so that Studio core names no game.

Acceptance
- AC1 Studio plugin contract: `{ module, panels, commands, previews }`.
- AC2 Card, deck, art-layer, rewards and attributes panels load only when the game declares their module.
- AC3 Studio separation scope at 0 hits (from 431).

Tasks
- MG-F11.2.1 Define the plugin contract and loader.
- MG-F11.2.2 Move the panels one at a time (decks → cards → art → rewards → attributes), with the Studio workflow tests green after each move.
- MG-F11.2.3 Ratchet the separation baseline down after each move.

### MG-F11.3 Studio redundancy pass

As an engine developer, I want shared dialog, menu, list/tile and model/UI/json patterns, so that Studio has less code doing the same job.

Acceptance
- AC1 Shared modules: `dialogKit` (exists), `contextMenu`, `tileList`, `selectionModel`, `undoableForm`.
- AC2 Every per-tab copy is replaced; net line reduction is recorded in the PR.
- AC3 The literal ratchet does not rise.

Tasks
- MG-F11.3.1 Write a duplicate-detection report (jscpd or a similar tool) for `tools/score-studio`.
- MG-F11.3.2 Extract the shared modules; replace copies cluster by cluster.

---

## MG-F12 AshenSpire mechanics port · P1 · M5

### MG-F12.1 Port by usage

As a player, I want ported mechanics to behave exactly like the legacy ones, so that the port is invisible.

Acceptance
- AC1 A portable-mechanics ratchet (15/281 today) only goes up; target ≥ 80%.
- AC2 Every ported mechanic has ≥ 3 cases plus a legacy-equivalence test using recorded combat replays.
- AC3 Port order follows measured usage in runsim (`tools/runsim.mjs`).

Tasks
- MG-F12.1.1 Instrument runsim to count which mechanics fire; rank them.
- MG-F12.1.2 Port in batches of 10, one batch per PR.
- MG-F12.1.3 After each batch, route legacy calls through the runtime and delete the legacy path.

### MG-F12.2 Remove hardcoded classes

As a designer, I want class behavior to come from the class record, so that adding a class needs no code.

Acceptance
- AC1 No `classId === '<id>'` branches; separation hits for class ids in `src-engine`/`src-model` at 0.
- AC2 Class records declare the behavior those branches encoded.

Tasks
- MG-F12.2.1 List every branch (about 270 file hits across reaver, starseer, rogue and warden).
- MG-F12.2.2 Move each into class data plus a module hook; one class per PR.

### MG-F12.3 Fold the framework

As an engine developer, I want the property framework's useful parts inside `engine/core`, so that one authority remains (per ADR-001).

Acceptance
- AC1 Nothing imports `src/framework`; the folder is deleted.
- AC2 The 43 framework tests run against `engine/core` and pass.
- AC3 `tools/framework-gate.mjs` is retired, or points at `engine/core`.

Tasks
- MG-F12.3.1 Move registries, compiler and validation into `engine/core`; keep their tests.
- MG-F12.3.2 Delete `src/framework/bridge.js` once its consumers read `engine/core`.
- MG-F12.3.3 Close `docs/framework-cutover-report.md` with a final status.

---

## MG-F13 AshenSpire structure and data · P1 · M5

### MG-F13.1 One content home

As a designer, I want all AshenSpire data under `games/ashenspire/`, so that a game is one folder.

Acceptance
- AC1 `content/source/` moves to `games/ashenspire/content/`; `content-build.mjs` takes `--game`.
- AC2 The 50 `balance*.json` files merge into module settings files validated by schema; values are identical (diff test).
- AC3 `src/content/generated/` is build output, git-ignored or `--check` guarded.

Tasks
- MG-F13.1.1 Move the folder with `git mv`; update paths in tools and tests.
- MG-F13.1.2 Map each balance file to its module; merge them; write a value-equivalence test.
- MG-F13.1.3 Classify `engine/modules/*` as engine (generic) or game (`stances`, `posture`, `enemy-relics`, …); move the game ones to `games/ashenspire/modules/`.

### MG-F13.2 Break layer cycles and monoliths

As an engine developer, I want dependencies to point one way and files to stay a reviewable size, so that changes stay local.

Acceptance
- AC1 `tests/layering.test.mjs` enforces the layer rank in `docs/ARCHITECTURE-MAP.md` (an import points down only: `src/ui` → `src/engine` → `src/model` → `engine/` → `src/content`); its `KNOWN_INVERSIONS` list (24 today, including model→engine) only shrinks, and reaches 0.
- AC2 No file in `src/` over 1,500 lines (today: `combat.js` 5,793, `screens/combat.js` 4,654, `main.js` 3,386, `screens/settings.js` 3,291, `actions.js` 3,016).

Tasks
- MG-F13.2.1 Extend `tests/layering.test.mjs` (rank check and shrink-only `KNOWN_INVERSIONS`) with the 1,500-line file cap.
- MG-F13.2.2 Split `src/engine/combat.js` by phase (setup, turn, resolution, end) behind the existing `dispatch` contract.
- MG-F13.2.3 Split `src/engine/actions.js` by op module, aligned with MG-F2.2.
- MG-F13.2.4 Split the screen monoliths when they move to scene views (MG-F14).

### MG-F13.3 Save v2

As a player, I want my existing saves to load after every change, so that I never lose progress.

Acceptance
- AC1 Save = `{ game, saveVersion, buildHash, state (runtime v2), meta }` through the storage adapter.
- AC2 Games declare their migrations; AshenSpire v1 saves migrate, tested with a corpus of real saves.
- AC3 A failed migration keeps the original save and reports it; nothing is overwritten.

Tasks
- MG-F13.3.1 Write `engine/contracts/save.schema.json` and the migration runner.
- MG-F13.3.2 Write the AshenSpire v1→v2 migration from `src/engine/save.js`.
- MG-F13.3.3 Build the save corpus `tests/fixtures/saves/`; add round-trip and migration tests.

---

## MG-F14 UI authority and cleanup · P1/P2 · M5

### MG-F14.1 One UI authority (per ADR-002)

As a designer, I want screens described once, so that Studio and the game show the same layout.

Acceptance (if the JSON screens are rendered)
- AC1 The DOM renderer draws `games/<id>/ui/screens/*.json` with components from `engine/ui/components`.
- AC2 Each hand-coded `src/ui/screens/*.js` retires once its JSON screen reaches visual parity (shot tooling).

Acceptance (if they are dropped)
- AC1 `engine/ui/components`, the screen JSON and the UI schemas are removed; the export docs are updated.

Tasks
- MG-F14.1.1 Port the screens in order: title, gameOver, rest, shop, reward, map, combat.
- MG-F14.1.2 Run a visual parity check per screen with the existing shot tools.

### MG-F14.2 Remove dead weight

As an engine developer, I want stubs and stale files gone, so that agents don't build on dead code.

Acceptance
- AC1 `engine/foundation/` is deleted; turn policy lives in the `turns` module settings; the tests are green.
- AC2 `multiplayer` is in the attic and indexed in `tools/README.md`.
- AC3 Every count in the README files is generated, with a `--check`.

Tasks
- MG-F14.2.1 Delete `engine/foundation/foundation.json`; move turn policy into the `turns` module settings.
- MG-F14.2.2 Move `engine/modules/multiplayer` to the attic until it has a design.
- MG-F14.2.3 Remove or regenerate stale counts and status text in `engine/mechanics/README.md` and `docs/score-studio/README.md`.
- MG-F14.2.4 Review `tools/attic/`: delete what the epic replaced; keep the rest indexed.

---

## MG-F15 Versioning and documentation · P1 · M2–M3

### MG-F15.1 Contract and build versioning

As an engine developer, I want engine contracts and game builds versioned independently, so that a change to the engine shows which games it breaks.

Acceptance
- AC1 Every `engine/contracts/*.schema.json` carries semver in `$id` (e.g. `ashen.commands@2`); a breaking change needs a major bump plus an upgrader.
- AC2 `game.json` pins the engine contract range it supports; the build fails on a mismatch.
- AC3 Game build versions use the repo's 4-part scheme (`MAJOR.MINOR.PATCH.BUILD`); BUILD bumps automatically in CI (`buildordinal.json`).
- AC4 `CHANGELOG.md` gets a per-game section generated from commits that touch `games/<id>/`.

Tasks
- MG-F15.1.1 Add a version-range check to `tools/build-game.mjs`.
- MG-F15.1.2 Add a contract-diff tool: it flags breaking schema changes that lack a major bump.
- MG-F15.1.3 Extend the existing build-ordinal step to per-game builds.

### MG-F15.2 Engine and game-authoring guides

As a designer or an AI agent, I want one guide for the engine and one for making a game, so that starting a new game needs no archaeology.

Acceptance
- AC1 `docs/engine/README.md`: layers, runtime contract, modules, commands, hosts, guards. Generated reference tables are linked, not copied.
- AC2 `docs/games/AUTHORING.md`: template → modules → content → scenes → input → build → Studio, worked through using Brick Break.
- AC3 `CLAUDE.md` points agents at both guides and the `engine-command` skill.

Tasks
- MG-F15.2.1 Write both guides after MG-F9.1 lands, so they describe working code.
- MG-F15.2.2 Add a link-check (`tools/linkcheck.mjs`) to cover them.

---

## Ratchets introduced by this epic

| Ratchet | Tool | Start | Target |
| --- | --- | --- | --- |
| Separation hits (studio / engine / src) | `separation-guard.mjs` | 431 / 51 / measured | 0 / 0 / 0 |
| Rules purity (random, time, storage) | `rules-purity.mjs` | measured | 0 |
| Direct input listeners | input ratchet | 49 files | 0 |
| Direct storage | storage ratchet | 27 files | 1 (adapter) |
| Legacy ops | ops test | 49 | 0 |
| Portable mechanics | mechanics test | 15 / 281 | ≥ 80% |
| Reverse-layer imports | `tests/layering.test.mjs` `KNOWN_INVERSIONS` | 24 | 0 |
| Files over 1,500 lines in `src/` | `tests/layering.test.mjs` | 21 | 0 |

## Risks

| Risk | Mitigation |
| --- | --- |
| AshenSpire regressions during the port | Parity tests, replay fixtures, one module per PR, legacy path kept until equivalence passes |
| Save loss | Migration corpus; never overwrite on failure |
| Two engines live for a long time | Ratchets with targets; ADR deadlines |
| Over-abstraction | Brick Break before Block Drop; a generic capability is added only when a proof game needs it |
| Agent can't finish Block Drop | Each gap becomes a generic story (MG-F10.1.2); the retrospective feeds the backlog |
| Studio churn collides with SS-001…SS-004 | Start F11 after SS-004 merges |

---

## Still needs inspection

This review read code, counted lines and grep hits, and ran the separation guard only. Items marked → F0.4 are now tasks in MG-F0.4; the rest still need an owner.

| # | Item | Why it matters | How to inspect |
| --- | --- | --- | --- |
| I1 → F0.4 | Full test suite state (1,877 files) | Ratchets need a green baseline | `npm run test:all`; record failures |
| I2 → F0.4 | Studio workflow browser tests | Studio refactors depend on them | `npm run test:studio:workflows`, `test:studio:dock-workflow` |
| I3 → F0.4 | Framework gate today | The ADR-001 decision depends on it | `node tools/framework-gate.mjs` |
| I4 | Which mechanics actually fire | Sets the port order (F12) | Instrument `tools/runsim.mjs` |
| I5 | Actual storage keys and save shapes in the wild | The save v2 migration corpus | Export real saves from desktop, mobile and the desktop app |
| I6 | Performance budget for adapters + validation | `docs/MOBILE-PERFORMANCE.md` limits | Profile combat on a phone before and after F1/F7 |
| I7 | Desktop app (`desktop/`) coupling | A host that is not covered here | Review the `desktop/` bridge vs the host adapters |
| I8 | `engine/export/unity` assumptions | The v2 state may break the Unity export | Run `tools/build-game.mjs`; check the Unity loader |
| I9 | Why the tools in `tools/attic/` and the listed failed tools failed | Salvage list for F11 | Full-history clone; `git log --follow` per tool |
| I10 → F0.4 | Open SS-001…SS-004 branches/PRs | Collision risk with F11 | `gh pr list`; check what's merged into `dev` |
| I11 | Studio redundancy (duplicate code measure) | Sizes F11.3 | `npx jscpd tools/score-studio` |
| I12 → F0.4 | Literal ratchet totals per file | Target setting for G4 | `node tools/score-studio-literal-baseline.mjs` |
| I13 → F0.4 | Studio coverage vs floor | Baseline for F11.1.4 | `node tools/studio-coverage.mjs --check` |
| I14 → F0.4 | CI workflows and runtime | Where the new checks go; time budget | `.github/workflows/*` |
| I15 | Accessibility and responsive parity for JSON screens | ADR-002 choice | Existing shot tools on 2–3 screens |
| I16 | License and asset constraints for new games | Template assets, fonts | `CREDITS.md`, `tools/hud-component-studio/FONT-LICENSE.txt` |
