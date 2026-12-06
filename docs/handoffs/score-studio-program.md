# Score Studio program: status and handoff

Anyone (person or AI tool) can pick this up from here. Read this file, then the linked docs.
It is updated and pushed whenever a step lands. Last update: 2026-12-05.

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
| `feature/StudioWalkthroughBlockers` | Studio walkthrough fixes: New branch, Manage branches search, Feature branch deploy, card triggers, Playtest fit and Start in a fight, Playtesting layout, Terminal/Output splitter, deck rules UI | All five fixes merged on the branch; core suite and ws:test green; one fix left (new cards start in Auto text so triggers write card text), then sandbox QA, PR into dev |
| `worker/StudioWalkthroughBlockers/*` | The workers' own branches for the above | Merged into the feature branch; delete after the PR merges |
| `chore/StudioCharacterModel` | Character model design and updated coverage plan | Being written (docs only) |
| `feature/StudioDebugLabels` (worker `worker/StudioDebugLabels/registry`) | Debug labels for owner feedback: live registry of UI objects, deterministic codes from config keys (old mockup codes kept as aliases), parents as an editable mapping, Debug > Labels… modal with checkable layers that update live, drag to reparent, a label picker | In progress |
| `feature/StudioKindRegistry` (worker `worker/StudioKindRegistry/kr1`) | Plan task KR1 (kind registry from games/ashenspire/studio/kinds/*.json) plus a Class kind, and retiring the "Custom Decks & Classes" modal into Class cards, Deck tiles, the Inspector and right-click actions | In progress |
| `feature/StudioPlaytestDebugger` (workers `.../bridge`, `.../causes`) | Playtest debugger. Wave 1: Studio-only debug bridge, live event stream in Output with filters, working Pause/Step/Run; engine "caused by" links with a byte-identical determinism proof. Wave 2 (after wave 1): inspect on hover/right-click with Open in Inspector/Code, cause-chain view, breakpoints, watch panel, save/replay. Protocol in docs/score-studio/PLAYTEST-DEBUGGER.md | Wave 1 in progress |
| `feature/StudioPlaytestDebugger` (wave 3, approved, starts when wave 1 lands) | Live editing in playtest, in this order: 1 selection sync (click in the fight opens the record in the Inspector and back); 2 live edits applied at the next safe point, orange overrides with Keep / Revert all, per-field apply timing as data; 3 act on the fight (right-click enemy: set HP, status, force next card, swap deck, kill; right-click hand card: edit, upgrade, duplicate, discard, exhaust; drag cards and statuses in from Studio; sandbox toolbar); 4 Step back and Restart from here via deterministic replay; 5 boss tools (phase scrubber, edit phases in Watch, Save as Fight setup) | Queued |
| `worker/StudioPlaytestDebugger/fights` | Custom fights: a Fight setup record (player character, deck or loadout, enemies with count and position, scene, seed, starting state) edited in a Studio form and as JSON in the Code view, played in the Playtest pane, savable as a real encounter | In progress |
| `feature/EmberDuelistsDemo` | Throwaway branch the walkthrough deployed to from Studio | Demo only; never merge |

Merged: #3275 (coverage map), #3271-#3274 (earlier Studio fixes and promotions).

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
