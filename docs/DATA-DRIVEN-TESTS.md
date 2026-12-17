# Data-driven tests: proposed list

Status: approved list (owner). A checker marked (built) runs from its `suites` entry.

## How they work

- One checker per kind of test, written once. It reads game JSON and compares the game with it.
- Every test is a JSON entry in `tests/registry.json` under `suites`:
  - `check`: which checker runs it.
  - `configs`: which game JSON files it reads (paths, so a moved file is one edit).
  - `criteria`: the success rule (seeds, limits, tolerances, which classes or files).
  - `on`, `lane` (core or discovered; a slow lane is not built yet), `category`, `$note`.
- No expected number is typed in a test. Expected values come from the same JSON the game reads.
- Adding a test is a new entry. Removing one is deleting the entry.

## Proposed checkers

| # | Checker | What it proves | Reads | Criteria |
| --- | --- | --- | --- | --- |
| 1 | `cardsMatchJson` (built) | Each card built in a fight has the cost, damage, block and effects its JSON says, before and after upgrade. | `core/cards.json` | card files, classes |
| 2 | `startingDecksMatchJson` (built) | Each class starts with the deck `starterDeck.json` lists. | `core/starterDeck.json` | classes |
| 3 | `enemiesMatchJson` (built) | Each enemy in a fight has the level and HP the JSON tables give (worked out in the checker), and the attributes and cards the profile functions build from its JSON. | `core/enemies/*.json` | enemies, levels |
| 4 | `statusesMatchJson` (built) | Each status (Ward, Bleed, Frost and others) triggers at the threshold and amount its JSON says. | status JSON | statuses |
| 5 | `rewardsRespectPools` (built) | Rewards and shops offer only cards their pools allow for the class. | `core/rewards.json`, `core/shops.json`, `core/classUnlocks.json` | profile, classes, seeds, pools, shop |
| 6 | `mapsRespectRoutes` (built) | Generated maps keep rest floors, shops and room odds from `routes.json`. | `core/routes.json`, `seats.json` | profile, tiers, seeds, tolerance |
| 7 | `cardLimitsRespected` (built) | No card has more effects or drawbacks than `CARD_LIMITS` allows. | `actionCosts.json` | card files |
| 8 | `settingsDefaultsMatchJson` (built) | Each setting (music, speed and others) starts at its configured default. | `balanceUi.json`, `actionPacing.json` and other setting JSON | settings (key to config path) |
| 9 | `generatedFilesCurrent` (built) | Each generated file matches what its generator builds now. | generator list | generator commands |
| 10 | `textKeysResolve` (built) | Every text key the game uses has a row in `uiStrings.csv`. | `uiStrings.csv` | source folders, file kinds, lookup names |
| 11 | `contentFilesValid` (built: parse, notes) | Every content JSON parses and each number has a `$note`. Schema checks are not built: no content file has a schema yet. | `games/ashenspire/content/*.json` | files |
| 12 | `fightsFinish` (built, slow lane) | Headless fights for each class against each enemy end without a crash within a turn limit. | `classUnlocks.json`, `enemies/*.json` | seeds, turn limit, action limit |
| 13 | `balanceBands` (dropped) | Removed at the owner's request (2026-11-29): simulated win rates do not reflect real play. | — | — |
| 14 | `toolsIndexed` (built) | `tools/README.md` names every tool (kept from today). | `tools/README.md` | none |

## Plan after approval

1. Build the approved checkers and their registry entries, one small PR per checker.
2. Switch off the old tests each checker replaces (category by category).
3. After a release with both, list the old files for you to approve deleting.

## What is already in place

- `tests/registry.json` lists all 1,393 test files and 10,250 named tests, each with an on/off switch.
- 65 old tests that pinned retuned numbers are switched off, each with its reason.
