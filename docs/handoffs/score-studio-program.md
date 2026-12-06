# Score Studio program: status and handoff

Anyone (person or AI tool) can pick this up from here. Read this file, then the linked docs.
It is updated and pushed whenever a step lands. Last update: 2026-12-05 (evening).

## Goal

The owner builds the whole game in Score Studio: every setting, menu, look, battlefield, enemy and card.
Nothing should need a hand edit of JSON or code.

## Decisions (owner, 2026-12-05)

- One character model for players and enemies: Character > Class > Loadout > Relics, Equipment, Decks > Cards.
- Any character has an `enemy` flag and a mode: scripted (fixed moves, like enemies today) or built (plays from its loadout like a player).
- Enemy moves are cards, in both modes.
- Studio shows Character cards and Class cards in the gallery, like Loadouts and Decks.
- The game reads its descriptive UI files (engine/ui, games/ashenspire/ui/screens) instead of retiring them.
- The unread enemy AI keys (lowHp*, smashIntoBlockBias) are wired in, with defaults that keep today's behaviour.
- Deck rules (smallest, largest, copies) are set in Studio, per deck and as defaults.
- New functionality is built in Studio wherever possible. When Studio lacks the infrastructure for it, fix the infrastructure first (generic record types, schema-driven sections and fields, gallery tile kinds, containment rules as data) so the feature itself is a Studio edit. Code is only for engine behaviour, and even then its knobs are Studio-editable.
- Studio and the engine are a reusable framework for other games. Record kinds, components, the containment hierarchy, mechanics modules and their schemas are data in the game package (games/ashenspire/). Studio and engine core name no AshenSpire-specific kind or id. Adding a component, re-parenting the hierarchy or swapping a module is a Studio edit.
- Full control: 100% of game config and engine knobs (AI, rule switches, modules, trigger vocabularies) editable in Studio, enforced by a CI coverage ratchet.
- Unity/Unreal-style building: drag and drop to compose (card onto deck, deck onto loadout, loadout onto class, class onto character, field onto section), right-click menus on every object (create child, variant, convert, find references, open in Code), and "Move to config" to turn a hard-coded tunable into JSON with an output-unchanged proof (and the reverse where it makes sense, such as scripted vs built characters). All generic over the kind registry.
- Triggers must work in a real fight (proved in the Playtest pane, not only headless), and tags/features can carry triggers too: every card carrying the tag inherits them, with tag filters on the event ("when you play a card tagged Fire"). One shared Triggers section component edits cards and tags. In progress on `worker/StudioWalkthroughBlockers/triggers`.
- Rule builder: the owner can practically program the game from menus and drag and drop. Any record (card, tag, status, relic, equipment, character, class, module) can carry many triggers, each with nested all/any/not conditions over game state, expression amounts (e.g. 2 x Fire cards in hand), branches, chained triggers, limits and priority. Edited in a Blueprint-style visual builder with a plain-words preview and a "test this rule" button in the Playtest sandbox. Designed in docs/score-studio/RULE-BUILDER.md (on `chore/StudioCharacterModel`), built in phases after card and tag triggers.

## Docs

- [Coverage map](../score-studio/COVERAGE.md): what Studio can edit today (about 27%), area by area.
- [Coverage plan](../score-studio/COVERAGE-PLAN.md): phased, PR-sized tasks to reach 100%.
- Character model: docs/score-studio/CHARACTER-MODEL.md on branch `chore/StudioCharacterModel` (being written).

## Work in flight

| Branch | What | State |
| --- | --- | --- |
| `feature/StudioKindRegistry` | Plan task KR1: kind registry from games/ashenspire/studio/kinds/*.json; Class kind with Class cards (starter counts, box art), deck Class field, active deck badge; Custom Decks & Classes dialog removed; stored gallery filters show new kinds; kind chip left-aligned | PR open, sandbox QA PASS 88/0 |
| `feature/StudioPlaytestDebugger` | Playtest debugger: Studio-only bridge, event stream, Pause/Step/Run, engine cause links, inspect + Causes pane, breakpoints, Watch, replay, custom fights (Fight setups), live editing step 1 (persistent frame, selection sync) | Wave 3 step 2 (live edits with Keep/Revert) in progress; then step back/restart, boss tools; then PR |
| `feature/StudioDebugLabels` | Debug labels: live registry, deterministic codes, editable parents, Labels pane with layers, picker | Done and reviewed; PR after the kind registry |
| `feature/EmberDuelistsDemo` | Throwaway branch the walkthrough deployed to from Studio | Demo only; never merge |

Merged: #3278 (walkthrough fixes: branches, branch deploy, card and tag triggers, playtest, deck rules), #3276 (character model and rule builder design), #3275 (coverage map), #3273 (review tests), promoted through #3279.

Known on dev, not caused by this work: 22 `tests/range-*` failures, 7 in card-zones / combat-snapshot-malformed, stale digests in engine-transaction-determinism (switched off).

## Next steps, in order

1. Finish `feature/StudioWalkthroughBlockers`: land the card-text fix, run sandbox QA (`npm run qa:sandbox -- <acceptance.json> --base origin/dev`), open the PR into dev, get another agent's review, merge, promote dev to review.
2. Merge the character model design (PR from `chore/StudioCharacterModel`).
3. Coverage Phase 0 (groundwork): see COVERAGE-PLAN.md.
4. Character model migration: every current enemy becomes a scripted character with byte-identical seeded fights, then Studio editors for each level, then built mode.
5. Remaining coverage phases: settings and menus, UI look, map and progression, audio and text.

## How the work is done (so another tool can continue)

- Testing happens in Score Studio. Every live proof authors in Studio, saves, deploys through Deploy & Lists and plays in the Playtest pane ("Start in a fight"). No hand edits to content JSON and no direct game URLs. If a step can't be done in Studio, fix Studio first.

- Rules: CLAUDE.md, CONTRIBUTING.md, CODE-STYLE.md. Content changes go through Score Studio (studio-edit and studio-extend skills).
- Each task: a worker branch `worker/<Topic>/<task>` cut from the feature branch, small commits pushed as they land, merged into the feature branch with `git merge --no-ff`.
- Before a PR: `npm test` (core lane), `npm run ws:test`, `npm run ws:register`, `node tools/urlpath-conversions.mjs`, and the touched test files.
- Merging a PR into dev: merge origin/dev into the branch, take dev's `src/content/changelog.generated.js`, keep both CHANGELOG lines, add this PR's receipt line under today's date, run `node tools/about-changelog.mjs --write` and `node tools/receipts.mjs --check --pr <n>`, push, wait for green CI and no unresolved threads, merge with a merge commit.
- After a merge into dev: wait for the build-stamp and architecture-sync commits, then open and merge a `dev` to `review` promotion PR (it has no CI checks of its own).

## Log

Short dated entries, newest last: what changed since the previous entry. Add one per change; never rewrite the note above for a status change.

- 2026-12-06: #3280 (kind registry, Class cards) open; Opus review asked for three fixes (closed sections reappearing, classes save key, game paths in kindStores), in progress. New branches started: `chore/StudioCoverageGuards` (Q1-Q3), `chore/EnemyFightSnapshots` (CM0), `fix/DevPreexistingTestFailures`, `feature/RuleBuilder` (RB1, RB3), `feature/CharacterModel` (CM2, CM1; cut from the kind registry), `feature/StudioCodeNavigation` (follow selection, breadcrumbs, code index, go-to, peek, references; cut from the kind registry). Debugger: live editing step 2 (Keep/Revert) in progress.
- 2026-12-06 (later): #3280 merged into dev (three more Codex fixes: test card id, duplicate keeps box art, gone inspected record, cleared built-in art stays cleared); promoting dev to review. #3281 opened (`chore/StudioCoverageGuards`, Q1-Q3 ratchets, review APPROVE); fixing a Codex P1 (exclude generated data modules from the literal ratchet) and a dev conflict. Ready on their branches, in review: `chore/EnemyFightSnapshots` (CM0; review asked for a core coverage test, regenerate docs, higher turn cap, second player policy), `feature/RuleBuilder` (RB1 vocab registries; RB3 condition trees started on `worker/RuleBuilder/conditions`), `feature/CharacterModel` (CM2 character sheets, CM1 Character kind). `feature/StudioCodeNavigation`: part A (follow selection, preview tab, breadcrumbs) landed; part B (code index, Go to JSON/Peek/Go to code/Find references) fixing line-number churn before review. Debugger live edits: fixing the profile-hash and value-check findings. This log now lives on `chore/StudioHandoffLog` until it merges.
- 2026-12-06 (evening): merged into dev and promoted to review: #3281 coverage guards, #3283 RB1 rule vocabularies, #3284 CM0 enemy fight snapshots, #3291 dev test fixes (enemies never retreat at the range cap; 46 snapshot fights regenerated), #3286 CM1+CM2 character sheets and Character kind. Open: #3289 RB3 condition trees (Codex fixes: event context normalised for every condition, derived stats, holder charge rules), #3290 debug labels (last Codex fix: Labels flyout counts as shown). Ready for PR after final review: `feature/StudioCodeNavigation` (QA 72/72). `chore/GuardsAfterRuleVocab` fixing 4 guard tests dev broke when #3281 and #3283 landed together. Debugger (`feature/StudioPlaytestDebugger`): step 3 act-on-fight and step 4 Step back / Restart from here merged into the branch; next: block Step back past a Keep, in-page rewind from checkpoints (<300 ms), step 5 boss tools. Follow-ups: auto-run lower-only ratchet register after merges; move two game paths out of Studio code; CM0 relic coverage; Peek editing for decks and classes.
- 2026-12-06 (night): merged and promoted: #3289 RB3 condition trees, #3290 debug labels, #3293 code navigation, #3295 guard fixes (dev's guard tests green again). Only `feature/StudioPlaytestDebugger` remains open from this wave: all 5 live-edit steps built (selection sync, live edits with Keep/Revert, act on the fight, Step back / Restart from here with in-page rewind, boss phase tools, Save as Fight setup); fixing two review findings (rewind must restore RNG counters; boss Keep must stop on a refused save), dev merged, sandbox QA running, then PR. Disk was full (6 GB free); 24 merged worktrees removed. Follow-ups: move RB1 vocab kind/field names and stance ids out of the engine modules into config; route triggerWords.js and contentEditor.json game paths through the adapter; auto-run the lower-only ratchet register after merges; CM0 relic coverage.
