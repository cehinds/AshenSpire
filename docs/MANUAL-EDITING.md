# Editing AshenSpire

Two parts, one page:

1. [Changing game content (`games/ashenspire/content/`)](#changing-game-content-contentsource): the shared content every game reads, as a "to change X, edit Y" table, with the five-step workflow, JSON basics, what stays code and the common mistakes.
2. [Visual Studio, game packs and recipes](#part-2--editing-ashenspire-without-an-agent): the Core game pack, interface layout and timing, named icons.

**Read this first: which file wins.** The default player game is **Core**. Core
installs its own pack, `games/ashenspire/packs/core/`, on top of the shared
content, and for the things below the pack's file wins. Edit those in the pack
([Core: edit the active game pack first](#core-edit-the-active-game-pack-first)),
then run `node tools/game-config.mjs build` and `node tools/game-config.mjs check`.

| In Core, this comes from the pack | Pack file |
| --- | --- |
| The cards in a Core deck (ids starting `core.`, such as `core.strike` and the class specials) | `cards.json`, costs in `resourceVariants.json`, pools in `cardPools.json` |
| A class's starting attributes, deck, equipment, special card and description | `characters.json` (and `starterDeck.json`) |
| How attributes turn into HP, draw and the rest in Core | `stats.json` |
| Enemy attributes, decks, behavior, boss phases and starting Poise | `enemies/<id>.json` (authored sheet; enemy rows in `characters.json` are generated) |
| Core enemy card data and overlays | `enemyCards.json`; an enemy sheet's `ai["card:<id>"].legacyMove` maps a card to a shared move. `coreOffense: "card"` opts damage/hits into Core; `coreSp: "card"` separately opts stamina cost, and `coreBlock: "card"` opts Block. Otherwise the shared move values stay authoritative. |
| Base reward cards and their statuses | `games/ashenspire/packs/base-cards/cards.json`, `statuses.json` |
| Map routes, rest services, shop offers, victory reward offers, class unlocks | `routes.json`, `rests.json`, `shops.json`, `rewards.json`, `classUnlocks.json` |
| One map floor's room type, in every act | `routes.json` `floorTypes`, like `{ "4": "shop", "8": "elite" }`. Not a floor a rest can land on (in Core 1, 5, 6, 7, 11); elites from floor 3. `{}` pins nothing. |
| Minimum stats to equip gear | none: Core switches equipment requirements off |

The rest (encounters, events, relics, items and equipment, progression,
balance numbers, interface text and the other tables in Part 1) comes from the
shared content in Part 1, in Core too. If an edit in Part 1 does not show up in
Core, check the table above and Part 2 for a pack file that owns it.

## Changing game content (`games/ashenspire/content/`)

Game content is JSON and CSV files in `games/ashenspire/content/`. You edit those, never the
JavaScript under `src/content/`. `node tools/content-build.mjs` compiles them into
`src/content/generated/`, which you never touch by hand. Design notes for each file
are in `games/ashenspire/content/CONTENT-NOTES.md`.

### To change... edit this file

Paths are inside `games/ashenspire/content/` unless they start with `src/`.

#### Cards and classes

| To change... | Edit this file | Notes |
| --- | --- | --- |
| Reaver, Starseer, Herald or Rogue cards | `cards/reaverCards.json`, `cards/starseerCards.json`, `cards/heraldCards.json`, `cards/rogueCards.json` | One row per card: cost, type, rarity, effects, text, upgrade. Copy a nearby row for a new card. |
| Cards any class can find; corrupted cards; weapon cards | `cards/colorlessCards.json`, `cards/corruptedCards.json`, `cards/armamentCards.json` | Weapon cards are mounted on a weapon by `weaponCardPackages.json`. |
| Extra spells and counters added for combat expansion | `cards/combatExpansionNewCards.json` | Same card shape as above. |
| Which cards a weapon gives | `weaponCardPackages.json`, `basicCardProfiles.csv`, `cardEquipmentExceptions.csv` | Basic strike/guard cards follow the weapon's profile. |
| Whether a card deals fire, frost and so on | `cardExposure.csv` | One row per card that carries a damage school. |
| Mana rules for spell cards | `cardManaPolicy.json` | Which cards must cost Mana. |
| A class's HP, starting relic, flasks, card pool | `classes.json` | Four classes: reaver, starseer, rogue, herald. In Core the pack sets HP, deck and special card. |
| A class's starting weapon and shield | `startingKits.csv` | One free baseline kit per class. Core uses the pack's `starterDeck.json` and `characters.json`. |
| Keyword tooltips (Exhaust, Retain...) | `keywords.json` | Five rows. Names and tooltip text only. |
| What a status does (Bleed, Burn...) | `statuses.json` | 56 rows. Stack mode, decay, tooltip. Expansion statuses are code; base-card statuses in Core are in the base-cards pack. |
| Stances | `stances.json` | Three rows. |

#### Enemies, encounters, events

| To change... | Edit this file | Notes |
| --- | --- | --- |
| An enemy's HP, attributes, deck, behavior and boss phases | `games/ashenspire/packs/core/characters/<id>.json` | Core enemy sheets are the source; generated enemy rows in `characters.json` and `_reference` files are checked by `node tools/character-sheets.mjs --check`. HP comes from attributes and level; set `stats.hp` (a whole number) to fix it, and difficulty, floor and tier HP scaling still apply on top. |
| Which enemies appear together, per region | `wealdEncounters.json`, `marchesEncounters.json`, `reachEncounters.json` | One row per fight: enemies, weight, pool, floor band. |
| Boss tougher or easier by tier | `balanceBossTiers.json`, `balanceSeatTiers.json` | See the balance table below. |
| Event text and choices | `events.json` | Choice ids go in `eventChoiceIds.json`, same length as the choices. |
| Who speaks an event line | `eventSpeakers.json`, `speakers.csv` | |
| Event gates and quest chains | `eventHistoryRequirements.json`, `eventChoiceHistoryRequirements.json`, `questChains.json` | |
| Map, towns, regions | `worldAtlas.json`, `locationPresentation.json` | Weather, music and scenes per place. |

#### Shops, items, companions

| To change... | Edit this file | Notes |
| --- | --- | --- |
| What shops sell and how often | `shops.json` | Prices and stock sizes are in `balanceShop.json`. Core's shop offers are the pack's `shops.json`; of the engine's `shops.json`, only the `blacksmith` table is read in play (the market and master tables were retired with the legacy shops). |
| Consumable books and tokens | `consumableBooks.json`, `consumableTokens.json` | Class skill books are also made from `classes.json`. |
| Flasks (potions) | `flasks.json` | Seven rows. |
| Relics | `relics.json` | The relic's combat effect is a separate rule: a row in `nodes.csv`, `nodeEffects.json` and `tagging.csv` that shares the relic's id. |
| Companions | `companions.json` | Two rows. |
| Weapons, shields, staves | `weapons.csv` | One row each. |
| Armour sets | `outfits.csv` | |
| Slots, modifiers, what a card modifier rewrites | `equipSlots.csv`, `equipMods.csv`, `equipTargets.csv` | The words a modifier may use. |
| Cards a piece carries | `equipmentGrants.csv` | |
| Minimum stats to equip | `equipmentRequirements.csv` | Core switches these off. |
| Smithing upgrades per tier | `itemUpgradeChanges.csv` | One row is one number change. |
| The Armoury screen layout | `armouryUi.json` | |

#### Characters and stats

| To change... | Edit this file | Notes |
| --- | --- | --- |
| The five attributes | `attributes.json` | Names and short names. |
| Point-buy presets | `attributeRules.json` | |
| Character creation screen | `characterCreation.json`, `creationModes.json` | Modes: starting points, minimum, maximum. |
| What each stat turns into (HP, Actions, Draw...) | `derivedStatRules.json` | |
| Action costs of cards and drawbacks | `actionCosts.json` | The cost table and its budget. |
| Core combat rules: Poise, ward, counters, accuracy, perception, range, stances, statuses | `fixCoreMechanics.json` | |

#### Progression

| To change... | Edit this file | Notes |
| --- | --- | --- |
| Card families (the ability ladder) | `progressionCardFamilies.json` | 40 rows. Lore text is in `progressionCardLore.json`. |
| Lessons (how abilities are learned) | `progressionLessonRecipes.json` | |
| Feats and what unlocks them | `progressionFeatRows.json`, `progressionFeatUnlocks.json` | Feat descriptions are computed. See "What is still code". |
| Progression relics | `progressionRelics.json`, `progressionRelicUnlocks.json` | |
| What a class unlocks at each level | `progressionUnlockRows.json`, `classMastery.csv` | |
| Outfits, characters and slots earned across runs | `unlocks.csv` | Gated by wins, bosses beaten and runs. |
| Gear needed at each level | `progressionGearRequirements.json` | |
| Grade budget for abilities | `progressionGradeRules.json` | The maths using it is code. |
| Class mastery levels and rewards | `classMastery.csv`, `balanceClassMastery.json` | |
| The class talent tree | `classTree.csv`, `familyNodes.csv`, `balanceClassTree.json` | |

#### Balance numbers (one file per topic)

| To change... | Edit this file | Notes |
| --- | --- | --- |
| Start of a run: draw, flasks, starting Cinders, deck size | `balanceCore.json` | Some rows say they are unused; the `$note` says so. |
| Costs a card pays when it names a resource | `balanceCosts.json`, `balanceMana.json` | Stamina, Mana and Actions floors. |
| Minimum deck size | `balanceDeck.json` | Rises with character level. |
| Rewards after fights: card choices, Cinders, rarity odds, flask drops | `balanceRewards.json` | Core's reward offers are the pack's `rewards.json`. |
| Shop stock sizes, prices, selling | `balanceShop.json` | |
| Rest sites: how much HP a camp or shrine heals | `balanceRest.json` | Core's rest services are the pack's `rests.json`. |
| XP from wins and kills | `balanceXp.json` | |
| Character XP needed per level | `balanceCore.json` (`level.xp`) | |
| Level-up points and level cap | `balanceLevelUp.json` (`maxLevels`) | `balanceLevels.json` holds the starting level and enemy scaling. |
| Skills: drafts, ranks, feat rhythm | `balanceSkill.json`, `balanceProgression.json` | |
| Feat and progression-relic numbers | `balanceProgressionFeats.json`, `balanceProgressionRelics.json` | |
| Relic powers (Forsaken Medallion and the rest) | `balancePowers.json` | |
| Sigils: strength, drop chance | `balanceSigils.json` | Sigil names, rarity, cost and text: `sigils.json`. |
| Card icon rail: icon order, groups, caps, size, colors, templates | `balanceCardIconRail.json` | Edit in Score Studio, Customize, Card icons. |
| Equipment: swapping, mounts, rarity bonuses | `balanceEquipment.json` | |
| Smithing stones and services | `balanceSmithing.json` | |
| Poise and stagger | `balancePoise.json`, `balanceStagger.json` | |
| Spell exposure and breaks | `balanceExposure.json`, `balanceArcaneExposure.json` | |
| Oath and other tag effects | `balanceTagMechanics.json` | |
| Boss and seat strength by tier | `balanceBossTiers.json`, `balanceSeatTiers.json` | |
| Endless Spire scaling | `balanceEndless.json` | HP and Strength added each loop. |
| Gauntlet test | `balanceGauntlet.json` | |
| Towns per act | `balanceAtlas.json` | |
| The act map's shape: floors, columns, paths, room-type odds | `mapActShape.json`, `mapShapeLimits.json` | `legacyActBosses.json` only migrates old saves; don't edit it. |
| Class and skill feats (retired) | `classSkillFeats.json`, `skillFeats.json` (no runtime reader grants them; the general `feats.json` is gone) | |
| How much enemy intent you see | `combatIntent.json` | |
| Counter and smash multipliers, damage and tag riders | `combatMatchups.json`, `combatExpansionMatchups.json` | |
| Survey quest lore | `surveyQuestLore.json` | |
| Seats (each region and its content) | `seats.json` | Changing a seat's `baseTier` changes enemy scaling. |
| Screen shake and hit-stop on big hits | `combatFeel.json` | Some numbers are written twice; the notes say which must match. |
| Music beds, scales and which region plays what | `music.json` | |
| Sound-effect recipes, families and hit tiers | `sfxRecipes.json`, `sfxFamilyIds.json`, `sfxHitTiers.json` | A recipe written as a name (`"hit": "hit_medium"`) reuses that recipe. |
| Interface sizes, HUD, tooltips, accents, audio, card motifs, hand layout, hold timings | `balanceUi.json` | |

#### Combat expansion tables

| To change... | Edit this file | Notes |
| --- | --- | --- |
| A spell's school and damage type | `combatExpansionCardOverlay.json`, `combatExpansionSpellProfiles.json`, `combatExpansionCardTables.json` | The projection reading them is code. |
| Martial card roles | `combatExpansionMartialOverlay.json`, `combatExpansionMartialTables.json` | |
| Armour and enemy expansion values | `combatExpansionEquipment.json` | |
| Counter text | `combatExpansionLore.json` | |

#### Words, tags and everything else

| To change... | Edit this file | Notes |
| --- | --- | --- |
| Any sentence the interface says | `uiStrings.csv` | Three lengths per id: `short`, `full`, `tip`. |
| Rules attached to tags (the tag tree) | `nodes.csv`, `nodeEffects.json`, `nodeRelations.csv`, `nodeTerms.csv`, `nodeVariables.csv`, `variableBindings.csv`, `tagFamilies.csv`, `tagging.csv` | Advanced. `tagging.csv` is 4,000 lines: who carries which tag. |
| Interface layout, sizes, timings | `content/config/ui/` | Different build: `node tools/config-build.mjs`. See Part 2. |

### Workflow

1. Edit the JSON or CSV file. Change one thing first.
2. Run `node tools/content-build.mjs`. One run is enough. It rewrites `src/content/generated/`.
3. Run `node tools/content-build.mjs --check`. It must finish with no error message.
4. Preview: `node tools/serve.mjs`, then open http://localhost:8080. `node tools/launch.mjs` also works and builds first (`npm start` does the same).
5. Commit (see CONTRIBUTING.md, "Commits & PRs"):
   - small commits, imperative subject of at most 72 characters;
   - commit the source file and the regenerated files that go with it;
   - never commit built HTML, and do not edit `CHANGELOG.md` or `buildordinal.json` by hand;
   - work on a branch and open a pull request into `dev`.

### JSON basics

- Text goes in double quotes: `"name": "Ember Hew"`. Single quotes are an error.
- Numbers have no quotes: `"cost": 2`. `"2"` is text, not a number.
- Every entry except the last in a list or object ends with a comma. The last one has no comma (a trailing comma is an error).
- Lists use `[ ... ]`, objects use `{ ... }`. Each must close.
- CSV files: keep the header row. Quote any cell containing a comma. Lines starting with `#` are comments.
- `"$note"` holds an explanation for the value beside it. It becomes the sentence shown for that number in Settings → Advanced (see `src/model/balanceNotes.js`). Keep a note accurate when you change its number.
- Keep ids unique and do not rename ids. Saves store them (a saved combat holds each card as a `cardId`, in `src/engine/combat.js`), and the game refuses two entries with the same id (`Duplicate id` in `src/model/validate.js`). To retire something, change what it does rather than its id.

### What is still code, and why

A few things are computed, so they cannot be a plain table. Ask a developer to change them.

| Still code | Why | Ask about |
| --- | --- | --- |
| The damage rule template (one template for five card kinds) | Its status list is derived from the other status rows. | `src/content/balance.js` |
| Gear sentences in the progression notes | Written from the gear requirement rows. | `src/content/balance.js` |
| Delays derived from tooltip settings (`hoverDelayMs`) | Computed from other settings. | `src/content/balance.js` |
| Ability grade maths | A formula, not a list. | `src/model/abilityGrades.js` |
| Feat descriptions | Built from balance numbers, tags and variable bindings. | `src/content/progression/feats.js` |
| Spell and martial "apply" functions | Real logic reading the expansion tables. | `src/content/combatExpansionCards.js`, `src/content/combatExpansionMartial.js` |
| Expansion statuses | Derived from rules. | `src/content/combatStatusRules.js` |
| Equipment lookups | Normalises the CSV tables into lookups. | `src/content/equipment.js` |
| Retired co-op cards | Inert data kept in a code file; no mode offers them. | `src/content/cards/coop.js` |
| Art, pose and landmark tables | Generated by the art tools. | `src/content/poseSprites.js`, `src/content/mapArt.generated.js` |

### Common mistakes and what you will see

Every message starts with `content-build: `.

| Mistake | Message |
| --- | --- |
| Broken JSON (comma, quote, bracket) | `<file>: <JSON error text>` |
| A card file that is not a list | `cards/<file>: a card pool is a JSON array of card rows` |
| CSV row with the wrong number of cells | `<file>: row N has X cells, header has Y` |
| Repeated CSV column name | `<file>: duplicate column '<name>'` |
| CSV with no rows | `<file>: no data rows` |
| Weapon with a bad range | `weapons.csv: row N ('<id>') has range '...' — every armament names one of ...` |
| Node with an unknown parent | `nodes.csv: '<id>' names parent '<x>', which is not a node` |
| A rule for a node that does not exist | `nodeEffects.json: '<id>' is not a node` |
| Variable with no binding | `nodeEffects.json: '<id>' reads variable '<v>', which has no default binding in variableBindings.csv` |
| Binding pointing at a missing balance number | `variableBindings.csv: '<node>.<variable>' names balance row '<path>', which is not a number in src/content/balance.js` |
| A new file the compiler does not know | `stray source file(s) the compile will never read:` |
| You forgot step 2 | `N generated file(s) are out of date — run: node tools/content-build.mjs` |
| You deleted a source file | `orphaned generated file(s) with no source: ... — delete them or restore their source` |

Other checks (unknown fields, duplicate ids, bad references) run in the game's tests
rather than the compiler. After any edit, run `node tools/content-build.mjs --check`
and `npm test`, or the test command in DEVELOPER.md.

---

## Part 2 — Editing AshenSpire without an agent

Artwork lives in [AI-Art, on branch `ashenspire`](https://github.com/cehinds/AI-Art/tree/ashenspire).
Follow [Art authoring in full Visual Studio](ART-AUTHORING.md) for separate
game/art checkouts, source editor previews, export and release/pin steps.
Game rules, editors, tests and generated runtime catalogs remain here.

## JavaScript style and generated identity

`.editorconfig` uses four spaces and LF for JavaScript modules by default, with
two-space overrides for hash-sensitive legacy modules and JSON. New or migrated
public APIs use PascalCase; private helpers use camelCase. Existing public APIs
keep explicit compatibility aliases while callers move. The checked-in UI
component models keep their serialized field names unchanged.

The `engine/kernel/` and `engine/runtime/` JavaScript plus
`src/model/formulas.js` and `src/model/fixCoreMechanics.js` are hash-sensitive
legacy inputs. Keep their existing two-space layout and use LF line endings;
do not reformat them as part of ordinary cleanup. `.gitattributes` enforces LF
for text source, JSON and CSS at checkout, while binary art and receipt folders
retain their existing `-text` rules. This policy does not itself rewrite files
already in the worktree. Edit generated data's authored source and regenerate it
with the source-specific compiler instead of editing generated output by hand.

Install the isolated naming/format/type-check tools with
`npm ci --prefix tools/code-quality --ignore-scripts`, then run
`npm run code:check`. `npm run code:format` rewrites only modules explicitly
listed in `tools/code-quality/policy.json`; review its diff before keeping it.
The naming ratchet checks authored exports broadly and records existing
lowercase callable exports in `tools/code-quality/legacy-public.json`. Private
method naming, public class/factory methods and formatting are checked only for
enrolled owners, so migration is staged rather than a mass rename or reformat.
To check the tool's own regression cases, run
`npm --prefix tools/code-quality run selftest`. These development tools live
under `tools/code-quality/` and are not game runtime dependencies. See the
[quality tool guide](../tools/code-quality/README.md) and
[owner policy](../tools/code-quality/policy.json).

### Test lanes and current Windows verification

`npm test` runs `node tests/run-node.mjs --no-selftests --no-discovered`: the
core engine lane and its curated repository/tool verdict checks. It excludes
discovered `*.test.mjs` files, browser doors and the isolated quality-package
selftests. `npm run test:all` runs the full runner;
`npm run test:pr` runs core followed by discovered tests with
`--discovered-only --no-slow`. Neither command includes the isolated quality
tool selftests; run them explicitly as above. Browser checks are separate and
must be selected by their current UI door and viewport. Do not treat old
selected-target-panel browser scripts as acceptance for the current HUD.

On Windows, the unsharded discovered command can fail before starting tests
with `ENAMETOOLONG`. Use all eight shards, preserving the same no-slow corpus:

```sh
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 0/8
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 1/8
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 2/8
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 3/8
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 4/8
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 5/8
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 6/8
node tools/verdict.mjs -- node tests/run-node.mjs --discovered-only --no-slow --shard 7/8
```

For the complete corpus, also run core and quality as described above, then
these remaining lanes sequentially with the required art packs available:

```sh
node --test tests/balance-doc.test.mjs
node --test tests/runsim-report-flags.test.mjs
node --test tests/simbot-decisions.test.mjs
node --test tests/simrun-loop.test.mjs
node tools/bundle.test.mjs
node tests/run-node.mjs --selftests-only --selftest-group link
node tests/run-node.mjs --selftests-only --selftest-group other
```

The four deliberately slow files are excluded from `test:pr`. The bundler
file runs separately; two UI contract files are already covered by core.
Use a disposable QA checkout for the exhaustive tool checks and retain its
exact commit, logs and clean-tree checks.
Prepare verified HTML artifacts from the same game source digest at
`build/AshenSpire.html` and `build/download/AshenSpire.html` before recording
the QA baseline; their two metadata checks otherwise add missing-artifact skips.

Verified Windows corpus (2026-11-11, Node 24.16): 1,040 discovered files were
accounted for, including 1,033 fast files and all four slow files. Fast results
were 8,134 passed and 15 skipped; slow results were 17 passed and one skipped.
There were zero remaining failures or cancellations. Separate gates passed:
core 151/151, bundler 145/145, exhaustive tool selftests 18/18, and isolated
quality selftests 6/6 plus naming and strict types. These counts overlap some
discovered coverage and should not be added into a unique grand total.

The full run used `5fc75370976`; its one missing build-fixture dependency was
fixed at `1f8aa560118`, then the entire affected 989-test partition reran green.
Unchanged lanes retain their original commit evidence. The original red receipt
is preserved. The 16 skips are existing platform-dependent checks and the
historical combat-v1 balance-report check, which does not cover the configured
Core build; no new skip was added. This supersedes the November 10 red baseline
of 95 failures, including the seven extraction guards and 88 portability failures.
See [JS15–JS18 in the cleanup checklist](CORE2-JS-CLEANUP.md) for exact hashes,
skip reasons and the accepted lane records. Browser acceptance remains separate.

Open the repository folder in Visual Studio (**File → Open → Folder**).
No solution conversion is needed. Install Node 22.14 or newer. Right-click
`package.json` for the **AshenSpire** tasks defined in `tasks.vs.json`.
Use **Serve without opening a browser** for the source game, then open the
printed local URL. **Build standalone** creates the portable game and stamps a
build; run it when ready to package your changes.

### Run startup and save owners

| Owner | Responsibility |
| --- | --- |
| `src/services/profileBoot.js` | Migrates stored settings, drops retired keys, and applies promoted defaults. `src/main.js` decides when each step runs for boot, archive restore, and portable import. |
| `src/services/runBirth.js` | Builds the complete starting run and RNG, including the reviewed deck, dealt deck modes, and seat draw. If birth throws, the app retains the previous run and RNG. Slot selection, registry rebuild, and combat ownership prep happen before birth. Map generation and the first save happen after adoption. |
| `src/services/runPersistence.js` | Stamps and writes the live run for explicit Save, reports failed autosaves without rejecting accepted play, and writes combat candidates with their committed RNG. Save and browser lock owners still control storage. |
| `src/services/entryCheckpoint.js` | Queues the fight's entry write with frozen RNG, drops stale entries, and retries a thrown write. `src/main.js` owns page events, when the queue is used, and the save notices. |
| `src/engine/savedRunContext.js` | Resolves a saved slot's profile and validates its run snapshot with field-addressed errors before the caller adopts the run. |
| `src/engine/saveTransfer.js` | Imports and exports portable backups; profile resolution and recovery are handled per slot so one unusable entry need not block other recoverable slots. |

### Extracted combat and settings owners

| Owner | Responsibility |
| --- | --- |
| `src/ui/models/CombatPlaybackModel.js` | Captures observer-projected combat display state and applies ordered playback receipts to that view. |
| `src/ui/models/CombatTargetingModel.js` | Builds the active card/flask target plan and rechecks legality before a target action is dispatched. |
| `src/ui/models/IntentFollowUpModel.js` | Tracks planned enemy follow-ups and reveals each move symbol only when that move's recorded Perception read succeeded. |
| `src/ui/components/combatMount.js` | Owns combat mount identity, detach cleanup and veil observation. |
| `src/ui/components/combatPlayback.js` | Owns active timelines, queued repaint and terminal playback handoff for a combat mount. |
| `src/ui/models/SettingsDraftModel.js` | Owns reset snapshots and generation-bound Settings Undo offers. |
| `src/model/enemyProjection.js` | Applies validated Core enemy movement and opted-in card overlays to shared enemy moves. |

## Core: edit the active game pack first

The default player game is **Core**. Its authored selection is
`games/ashenspire/game.json`, which selects
`games/ashenspire/bundles/core/bundle.json`. That bundle installs both
`games/ashenspire/packs/core/pack.json` and `packs/base-cards/pack.json`.
Edit these source files for the Core player flow:

| Change | Core source owner |
| --- | --- |
| Basic player card costs, effects, text and named icons | `games/ashenspire/packs/core/cards.json` |
| Base reward cards and statuses | `games/ashenspire/packs/base-cards/cards.json` (`definition`), `statuses.json`; preserve each frozen `provenance.sourceProposal` |
| Equipment and its modifiers | `games/ashenspire/packs/core/gear.json` |
| Core enemy card data and overlays | `games/ashenspire/packs/core/enemyCards.json`; each enemy sheet maps `ai["card:<id>"].legacyMove` to the shared move, `coreOffense: "card"` opts damage/hits into Core, `coreSp: "card"` separately opts stamina cost, and `coreBlock: "card"` opts Block |
| Player attributes, decks and behavior | `games/ashenspire/packs/core/characters.json` |
| Enemy attributes, decks, behavior and boss phase hooks | `games/ashenspire/packs/core/characters/<id>.json` (authored source); enemy rows in `characters.json` are generated |
| Card pools, starting hands, routes, rewards, shops and rests | Matching JSON in `games/ashenspire/packs/core/` |
| Class and weapon XP rates | `games/ashenspire/bundles/core/bundle.json` → `modules.progression.settings.classXpMultiplier` / `weaponXpMultiplier` |
| Step gaps, animation duration and playback | `content/config/ui/presentation/actionPacing.json` → `motion` and `behavior` |

The Visual Studio **Compile Core game profiles**, **Check Core game profiles**
and **Build game artifact** tasks run these commands.
After an authored enemy-sheet edit, run `node tools/character-sheets.mjs --write`
to regenerate its projections, then `node tools/derived-tables.mjs` and
`node tools/character-sheets.mjs --check`. `--check` alone only reports stale
projections. For an `enemyCards.json`-only edit, no enemy-sheet write or
derived-table regeneration is needed. Then run `node tools/game-config.mjs build` and
`node tools/game-config.mjs check`. The game-config compiler regenerates the catalog,
base-card projection and compatibility lock; do not hand-edit these outputs or
relax compatibility checks to accept them. Run `node tools/build-game.mjs` to
write the derived artifact and summary. `node tools/build-game.mjs --check`
verifies the summary against the in-memory artifact without writing either file.
This is separate from packaging the standalone HTML. After pacing edits run
`node tools/config-build.mjs` and its `--check`, followed by the game artifact
build/check. Keep generated source/lock/summary changes with their source edit;
the full `dist/build/` artifact is ignored.

### Which changes reach an existing run?

| Lifetime | Source and behavior |
| --- | --- |
| Run profile | `games/ashenspire/game.json` selects the bundle and its packs. Module defaults and schemas live in `engine/modules/`. The resolved profile pins selected content and module settings, such as class XP rate and action policy. New runs use the rebuilt profile; existing supported saves keep their pins across devices. Backup import resolves the pinned profile independently for each slot, so one incompatible slot does not prevent other recoverable slots from importing. |
| Saved run snapshots | Serialized fields retain their authored compatibility contract. Malformed snapshots are rejected with a field-addressed reason; other recoverable slots remain usable. Use saved-profile and snapshot tests when changing serialization or import behavior. A compiler `--check` validates generated output, not continuation of an existing historical run. |
| Run range policy and prologue overrides | A run captures its range policy when created. Older policies without `maxRange` retain the Ranged band. Saved `gameConfig.prologue.*` overrides take precedence over current device settings and defaults. Opening values absent from the snapshot can still follow current settings. Retired balance overrides have no effect in Core. |
| Active fight | A combat snapshot carries its FixCore rules, reaction and range state, paid actions and RNG position. FixCore rules are runtime-hashed; restore uses the saved rules for that fight, and a changed runtime identity may make existing pins incompatible. Within a compatible runtime, a new fight resolves FixCore defaults when there is no carried override. Its profile and range policy stay pinned. |
| Live framework combat tuning | Edit `content/framework/mechanics.json` for Evasion and Precision, Counter return and decay, and Reflect fractions and cap. The loaded values apply even to a resumed fight. For example, restore clamps stored Reflect stacks to the current cap. Counter has a separate code-level safety ceiling for stored counts. |
| Presentation and device preferences | UI pacing defaults come from `content/config/ui/presentation/actionPacing.json`; inspection hold/tolerance and Settings Undo duration have their own `combatInspection.json` and `settingsUndo.json` owners. Supported device settings can override pacing defaults; the new hold/tolerance and Undo values have no device override. These values are not gameplay profile pins. |

After a live framework edit, run `node tools/framework-data-build.mjs` and
`node tools/framework-data-build.mjs --check`. Both validate the Accuracy,
Counter and Reflect settings against
`engine/contracts/framework-combat-mechanics.schema.json`. Invalid input stops
the compiler before it writes any generated framework module. Live tuning
leaves the game profile catalog and compatibility lock byte-for-byte the same.
The standalone package still needs a rebuild to include the new values.

Precision status and HUD explanations substitute the two declared live values
from `mechanics.json`; unsupported template tokens fail framework validation.
Counter help reads the same live stack fraction as resolution, while combat
logs describe the recorded receipt rather than recalculating from current rules.

### Worked recipe: a Core boss card overlay with two hits

Find `ashheartDragon.ashBreath` in Core `enemyCards.json`. Its damage effect
has `amount: 18` and `hits: 2`, and the matching card entry in
`games/ashenspire/packs/core/characters/ashheartDragon.json` opts in with
`coreOffense: "card"`. Change the damage `amount` from `18` to `17`, keeping
`hits: 2` and the parameterized `textTemplate`. Run the enemy-sheet check,
`node tools/game-config.mjs build`, and `node tools/game-config.mjs check`, then
inspect the projected card and a real hit receipt. The Stitched King's
`graspingHands` is not an equivalent recipe: its card entry has no
`coreOffense: "card"` opt-in, so editing that card effect does not retune the
Core move. Equipment, ratings, defenses and statuses can further change each
hit; base 17 × 2 does not promise 34 HP lost. Use the receipt's
base/modifier/defense breakdown before changing an authored base to compensate
for an active modifier.

### Worked recipe: XP and pacing defaults

To make Core class training twice as fast, set
`modules.progression.settings.classXpMultiplier` to `2` in the Core bundle;
leave `weaponXpMultiplier` at `1` to preserve weapon training. Rebuild/check
profiles and the game artifact. New runs snapshot the resolved module
settings; existing runs retain their authored snapshot, so verify with a new
run instead of silently changing an old save's compatibility identity.
For a shorter pause between action stages, change `motion.stageGapMs` in
`actionPacing.json` from `500` to `250`; `motion.animationStepDurationMs`
(currently `390`) controls animation steps separately, and
`motion.spritePlaybackRate` controls sprite playback. Compile/check the
presentation config and game artifact. Verify a fresh run with default
settings: saved player settings can override these defaults. Change one timing
at a time and inspect a multi-hit action on desktop and phone.

## Current/legacy content owners

These owners still serve active optional profiles and shared content. They do
not replace the Core pack owners above. A legacy converter can rewrite pack
JSON: review its diff before compiling if you run one deliberately.

| Change | Edit here | Verify |
| --- | --- | --- |
| A base card's costs, effects, text or icon | `games/ashenspire/content/cards/*.json`; the retired co-op cards remain, inert, in `src/content/cards/coop.js` | Compile authored content; Fast core tests |
| Shared progression ability grades and riders | `src/content/progression/cardFamilies.js`, `cards.js`, `lessons.js`, `cardRecipeText.js` | `node --test tests/progression-card-content.test.mjs` |
| Enemy definitions | `games/ashenspire/content/act1Enemies.json`, `act2Enemies.json`, `act3Enemies.json`; shared expansion owners in `src/content/enemyExpansion.js` | Compile authored content; Fast core tests |
| Weapons, starting kits, mounted cards | `games/ashenspire/content/weapons.csv`, `startingKits.csv`, `weaponCardPackages.json`; shared progression gear in `src/content/progression/gear.js` | Compile authored content; Fast core tests |
| Relics, statuses, flasks, stances | Matching JSON in `games/ashenspire/content/`; expansion rules in `src/content/combatStatusRules.js` | Compile authored content; Fast core tests |
| Progression, experience, unlocks | `src/content/progression/rules.js`, `unlocks.js`, `feats.js`; existing table-driven unlocks in `games/ashenspire/content/unlocks.csv` | Fast core tests; check saved and new runs |
| Balance and rules | `src/content/balance.js`, `combatRules.js`, `actionCosts.js` | Fast core tests; update `SPEC.md` first for contractual changes |
| Animation/hold/tooltip timing | `content/config/ui/tokens.json`, matching component/screen/presentation JSON; follow the importing `src/content/` shim | Compile presentation configuration; Check presentation configuration |
| Layout, sizes, positions and layers | `content/config/ui/scenes/`, `components/`, `screens/`; `styles/kit.css` for shared styling | Compile presentation configuration; check phone and desktop views |
| A label or explanation | `games/ashenspire/content/uiStrings.csv` | Compile authored content |
| Named interface icons | `src/content/uiIcons.js`; authored rows use its readable IDs | Check named icon vocabulary |

The detailed ownership contract is [ARCHITECTURE-MAP.md](ARCHITECTURE-MAP.md).
Compiler instructions and table conventions are also in
[games/ashenspire/content/README.md](../games/ashenspire/content/README.md) and
[content/config/README.md](../content/config/README.md).

## A small, safe editing cycle

1. Save a Git commit or copy the file before editing. Change one item first.
2. Keep IDs unchanged when editing an existing item; saves and references use
   those IDs. For a new item copy a nearby row, give it a unique ID, and update
   any pool, recipe, encounter or loadout that should expose it.
3. JSON requires double quotes and no trailing commas. Preserve CSV headers;
   quote text containing commas and use doubled quotes inside quoted cells.
4. Run **Compile authored content** after changing `games/ashenspire/content/`, or
   **Compile presentation configuration** after changing `content/config/`.
   Their **Check** tasks detect stale projections without writing files.
5. Run **Fast core tests**, serve the source game and inspect the changed item.
   Keep compiler outputs with the source change. Never edit
   `src/content/generated/` or `src/config/generated/` by hand.
6. Package with **Build standalone** when the source game behaves correctly.

Core progression and older authored pools are separate active owners. Check the
selected game profile before deciding that an item is unused.

## Readable icon IDs

Use `"icon": "attack"` or `glyph: 'shield'`, rather than pasted pictograms.
The central vocabulary lists the existing vector names: `attack` and `sword`
for attacks, `skill` for skills, `health`/`mana`/`stamina`/`actions` for resources,
`shield`/`block`/`armour` for protection, `bleed`/`burn`/`frost`/`blight` for
statuses, and `relic`/`quest`/`progression` for rewards and navigation.
`engravedIconUrl(id)` resolves these names to the existing reviewed SVG assets;
character, enemy, weapon and card paintings retain their existing asset IDs.
`uiIconText(id)` supplies concise text when artwork is unavailable. Escaped
legacy aliases in the central table exist only for old saves/configuration.

## Dormant code

The [archive record](archive/core-renewal/README.md) explains the one verified
inactive presenter retained outside the runtime tree, including its original
path and restoration procedure. An absent text-search result alone is not
proof that another module is unused: inspect imports, dynamic registries,
authored component references, previews, tests and tooling before archiving it.

### Original class and map symbols

Author icon fields with readable IDs from `src/content/uiIcons.js`. `historic-*`
IDs name a fixed whitelist of the original class/location glyphs; their escaped
code points live only in that registry. They do not require new SVG asset files.
Generic vector IDs such as `progression`, `sword` and `madness` keep their existing
artwork. Saved raw-symbol aliases keep their existing generic-ID compatibility;
use an explicit historical ID to request the original glyph rather than an alias.
DOM/HTML icons inherit the caller’s color and box. URL-only consumers receive an
encoded SVG with an explicit gold fill. Map node faces use inline text so their
existing type, reachable and current-state tints still apply. Custom named vector
IDs and custom visual DOM nodes keep their existing rendering paths.
