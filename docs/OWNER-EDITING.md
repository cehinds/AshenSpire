# Owner editing: change the game without code

Four commands. Run them in a terminal opened in the repo folder (`C:\repos\AshenSpire`).

| Command | What it does |
| --- | --- |
| `npm run sync` | Moves your copy to the newest `dev` (on a local branch `owner/editing`). Run it before you start. |
| `npm run play` | Builds, checks, and opens the game. Saving a file reloads the page. |
| `npm run check` | Builds and checks only. Add `-- --full` to also run the core tests. |
| `npm run ship -- "Short title"` | Opens a pull request into `dev` with your edits. |

## The loop

1. `npm run sync`
2. `npm run play` and leave it running.
3. Edit a JSON file (table below) and save. The game reloads by itself.
   - If the page shows a red error bar, read it, fix the file, save again.
4. Happy with it? Stop `play` with `Ctrl+C`, then:

   ```powershell
   npm run ship -- "Tougher Husk Brute"
   ```

   - It makes a branch `feature/Owner...` from `origin/dev`.
   - One commit per file you changed, named from the change, such as `Raise Husk Brute poiseMax 5→6`.
   - It rebuilds the game data, runs the checks and the core tests (about two minutes), pushes, opens the pull request, and adds the changelog entry.
   - Add `--quick` to skip the core tests. Add `--dry-run` to only list what it would ship.
5. Open the link it prints. When the checks on GitHub are green, press **Merge pull request** (merge commit).
6. `npm run sync` again. Your shipped edits are cleared; anything not shipped is kept, with a backup copy in `.owner-backup/`.

## Edit with forms (Score Studio)

1. Run `npm run play`.
2. Open http://localhost:8080/tools/score-studio/ and choose **View > Game content**.
3. Pick a section: Starting decks, Card pools, Cards, Enemies, Enemy cards, Relics, Map rules or Wording.
4. Pick an entry on the left, change a field on the right.
   - **JSON** shows the whole entry as text, for anything without a field.
   - Cards show "Effects 2 · Drawbacks 1", red if over a limit you set.
   - **Wording** edits every line the game says (`games/ashenspire/content/uiStrings.csv`).
     Rows are grouped by the first part of their id; search finds an id or any text.
     Each form shows a preview with `{tokens}` filled from samples.
     Red notes name a token the code does not pass; yellow notes break a copy rule.
     Samples and copy rules live in `tools/score-studio/contentEditor/wording.json`.
     `?contentSection=wording` in the Studio address opens it directly.
5. **Save** writes the file; the game tab reloads by itself.
   - **Revert** reloads the file from disk.
   - **Check** runs every check and shows any FAIL lines.
   - If the file changed on disk since you opened it, Save refuses and reloads it. Make your edit again.
6. Ship from Studio (below), or as usual: `npm run ship -- "Short title"`.

The sections, fields and words come from `tools/score-studio/contentEditor/*.json`.

## See your changes and ship from Studio

- **Changes** (Game content toolbar) lists every content file you changed since `dev`.
  - One row per change: entry, field, old value, new value. Hover a row for the full sentence.
  - JSON and CSV files both show. A file that no longer parses shows its error.
- **Ship** runs `npm run ship` for you and shows its lines as they come.
  - Type a pull request title, or leave it empty to use the first change.
  - It checks the game data first. A failed check stops it; nothing is pushed.
  - It refuses while you have unsaved edits. Save first.
  - When done, the pull request link shows. Saving and Check wait until Ship ends.
- Words live in `changeListUi.json`; server messages in `contentApi.json`.

## Where things live

All paths are from the repo folder. `core` means `games/ashenspire/packs/core/`.

| To change | Edit |
| --- | --- |
| Starting deck per class | `core/starterDeck.json` (`classDecks`) |
| Card pools (what rewards can offer) | `core/cardPools.json` |
| A card's cost, effects, text | `core/cards.json` |
| Enemy attributes, level, deck, behaviour | `core/characters/<enemy>.json` (above the `derived` block) |
| Enemy cards and abilities | `core/enemyCards.json` |
| Relics | `games/ashenspire/content/relics.json` |
| Words the game says (buttons, tooltips, messages) | `games/ashenspire/content/uiStrings.csv` |
| Map rules: room odds, rest floors, shops, branches | `core/routes.json` |
| Anything else | `docs/MANUAL-EDITING.md` has the full table |

## Common edits

- **Enemy HP**: HP comes from the enemy's level and attributes. Raise `levelProfile` `min` and `max`, or move `constitution` earlier in `attributePriority`.
- **Card damage**: in `core/cards.json`, find the card by `"name"`, then change `"amount"` in its `"damage"` effect. Change `textTemplate` too if the words name a number.
- **Starting deck**: in `core/starterDeck.json`, change `"copies"`, or add a line `{ "card": "core.cardId", "copies": 1 }`.
- **Map**: in `core/routes.json`, `typeWeights` sets how often each room appears, `restFloors` which floors rest.

## Card limits

`games/ashenspire/content/actionCosts.json`, block `CARD_LIMITS`:

- `maxEffects`: most effects one card may have. `null` means no limit (the default).
- `maxDrawbacks`: most drawbacks one card may have. `null` means no limit (the default).
- Drawbacks are: losing HP, discarding, adding cards to your deck, delayed charges, Exhaust, Ethereal, and a debuff such as Frail on yourself.
- `selfDebuffStatuses`: which statuses on yourself count as a drawback.
- `cardFiles`: which card files are checked.

Set a number and `npm run check` names each card over it, for example:

```text
FAIL games/ashenspire/packs/core/cards.json: core.backstep (Backstep) has 2 drawbacks: frail on self, exhaust. The limit is 1 (maxDrawbacks).
```

## Drawbacks in Combat Power

`games/ashenspire/content/scoring.json`, block `drawbackCount` (also in Score Studio, Weights, "Drawback Cost"):

- `surchargeEnabled`: `true` to make drawbacks lower a card's Combat Power. Off by default.
- `weight`: Combat Power per drawback (negative lowers it), for example `-5`.
- `multiplier`: `true` to make each drawback scale the card's positive score instead, for example `-0.1` is 10% less per drawback.

## Mechanics: Ward, Block, Bonus Poise, Poise, Staggered

Each one is a single file in `games/ashenspire/content/features/defense/` (`ward.json`, `block.json`,
`barrier.json` for Bonus Poise, `poise.json`, `staggered.json`).

- **Numbers**: change them under `values`. Every tooltip that names the number updates itself.
  - Ward HP per stack: `ward.json` `values.hpPerStack`.
  - Bonus Poise per stack: `barrier.json` `values.poisePerStack`.
- **Switch one off**: set `"enabled": false`. Its status is never applied, and the damage steps its
  own rules run are skipped (other steps that read it find nothing to do).
  - A feature that needs it (`requires`) goes off too.
  - Poise is off in Core: `poise.json` has `"enabled": false`. Poise's switch goes into the game
    profile, so Bonus Poise and Staggered still follow each fight's own Poise setting.
- **Words**: tooltips sit under `parts.status.tooltip`; write a number as `{values.hpPerStack}`.
- **Rules** list what the feature does, step by step, from `games/ashenspire/content/features/methods.json`.
- **Mistakes**: the build names the file, the field and what is wrong (an unknown `{token}`, method or
  requirement).
- The folders in `engine/mechanics/` for these features are made from the files. Do not edit them.
- `fixCoreMechanics.json` and `statuses.json` hold `{"$feature": ...}` lines where these used to be.
  Leave them as they are.

## Switch tests on or off

`tests/registry.json` lists every test file and every test inside it.

- Switch one test off: set it to `false` under its file's `tests`, and add a line to `reasons`:

  ```json
  "tests": { "Defend authors 0 Block": false },
  "reasons": { "Defend authors 0 Block": "Old number; Defend changed." }
  ```

- Switch a whole file off: set its `"on"` to `false` and add `"reason"`.
- Switch a whole category off: in `categories`, add `"on": false` and `"reason"` to it.
- Or in Score Studio: Game content > Tests.
- Move a file to another category: add its path to that category's `files`.
- A file whose tests are all off does not run. Every skipped test prints as `SKIP` with its reason.
- Added, renamed or removed a test? Run `npm run tests:registry`. Your switches are kept.
  - Until you do, new tests still run (on). `npm run check -- --full` fails only if a switched-off test was renamed or removed.
- The planned data-driven tests are listed in `docs/DATA-DRIVEN-TESTS.md`.
- Add a data-driven test: copy a `suites` entry in `tests/registry.json`, give it a new name, and
  point its `configs` at the files it should read.
- Switch one off: set its `"on"` to `false` and add `"reason"`. To switch off one checked item,
  add it to `criteria.off` with its reason.
- `criteria` are the success rule: the limits, files or commands the test must meet.

## When something goes wrong

| You see | Do this |
| --- | --- |
| `FAIL <step>` and a message naming a file | Fix that file, save, `npm run check`. |
| `Unexpected token` or `JSON` in the message | A comma, quote or bracket is wrong. See JSON basics in `docs/MANUAL-EDITING.md`. |
| `... also changed on dev and the edits clash` | Copy your change somewhere, run `npm run sync`, redo the edit, ship again. |
| `sync stopped. These files changed and are not game content` | You changed a code file. Undo it in VS Code (Source Control, Discard) or ship it another way. |
| `gh auth status failed` | Run `gh auth login` once. |
| `ship` stops before pushing | Nothing went to GitHub. Fix the error and run it again. |

## Change the commands themselves

The four commands read three JSON files in `tools/owner/`. No code edit is needed.

| To change | Edit |
| --- | --- |
| Which build, check and test steps run, and in what order | `ownerTools.json` (`buildSteps`, `checkSteps`, `testSteps`) |
| Branch prefix, base branch, flags, limits, backup folder | `ownerTools.json` (`git`, `flags`, `limits`, `files`) |
| Which folders count as game content | `ownerTools.json` (`editableRoots`, `editableFiles`, `editableExtensions`) |
| Any message the commands print, the pull request text, the changelog line | `ownerText.json` |
| How a commit names a change ("Raise X 5→6") | `ownerDiff.json` (`phrases`) |

`{name}` in a message is filled in by the command. Keep the names; change the words around them.
The changelog line (`receipt.line`) must keep its start, ``- **{title}** ([#{pull}]({url}), `{stamp}`)``, or the changelog checks cannot find it.

## Rules that still apply

- Never commit built HTML or `buildordinal.json`. `ship` already leaves them out.
- Never push to `main`. `ship` only targets `dev`.
