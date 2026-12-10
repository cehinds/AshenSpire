# Score Studio coverage plan: build the whole game in Studio

The owner's goal: "I want full control over the game via the tool". Every setting, option, menu,
colour, component, view, battlefield, character, enemy behaviour, stat, starting card, mechanic and
engine knob is set in Score Studio. Today about a quarter is (27% by source, 26% by kind); the map
is [COVERAGE.md](COVERAGE.md). The character and enemy design is
[CHARACTER-MODEL.md](CHARACTER-MODEL.md); the rule builder is [RULE-BUILDER.md](RULE-BUILDER.md).

Owner direction (2026-12-05): build new features in the tool; where the tool lacks the
infrastructure, fix the infrastructure first, so each later feature is a Studio edit. Keep the game
data apart from the engine and Studio, so another game can use both.

Phase 0 is that infrastructure. After it, most tasks are Studio edits. Each task is one pull request
into `dev`, sized for a coder agent. Task ids match the `task` column of
[coverage-rules.json](coverage-rules.json).

## End state and the ratchet

- Done means 100% of game config sources have a Studio surface, counted by
  `node tools/studio-coverage.mjs`.
- Engine knobs count: AI profiles and policies, rule toggles, module switches and settings, hook and
  trigger vocabularies. Each is read and edited through the schema-drawn surfaces (X3, G2).
- The ratchet (Q1) fails CI when coverage drops, when a config file lands with no rule, or when a JS
  file gains a tunable literal. The floor rises at the end of each phase:

| After phase | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Floor, % of sources | 30 | 45 | 60 | 70 | 80 | 92 | 100 |

The floors are estimates; the ratchet always holds the best value reached.

## How to read the tables

- **How**: "Studio edit" means the change is made in Studio (studio-edit skill) once the named
  infrastructure exists. "Code" means a coder writes it; its knobs must still land in Studio.
- **ER**: needs an engine reviewer (`ashen-reviewer`): engine, saves, combat output.
- **Needs**: tasks that must merge first.

## Every task, done means

- Values reach Studio through data: a kind file, a section, a field set, or a module schema
  (studio-extend skill, step 1). No bespoke editor per kind.
- A JS-to-JSON move proves the game output is unchanged before and after (CODE-STYLE.md).
- A node test edits one value on a temp copy and saves only that value (studio-extend, step 3).
- The task's rule in `coverage-rules.json` moves to its new status; `node tools/studio-coverage.mjs`
  regenerates `coverage.json` and the COVERAGE.md tables; `--check` and the ratchet pass.
- Visible changes go through sandbox QA with 1280x800 and 390x844 screenshots (CLAUDE.md).
- Code follows CODE-STYLE.md; pass it and the studio-edit and studio-extend skills into the brief.

## Shared files and merge order

- `contentEditor.json` (in the game package after PK2): each new section adds one `$include` line.
  Two tasks conflict only on that line; keep both.
- `tests/registry.json`: rerun `npm run tests:registry` after a merge instead of hand-merging.
- `games/ashenspire/content/uiStrings.csv`: new label rows append; keep both sides.
- `tools/style-lint-baseline.json`, `tools/uistrings-baseline.json` and the Q1, Q2 baselines:
  rewrite with the tool's `--write-baseline` after a merge.
- Tasks that share a code file are marked "after" below and run one after the other.

## Phase 0: infrastructure, so every later feature is a Studio edit

Ordered by how much each blocks. Lanes run in parallel; a lane is in order.

### 0a. Guards first

| Task | What | Files | How | Size |
| --- | --- | --- | --- | --- |
| Q1 | Coverage ratchet: a test runs `studio-coverage.mjs --check` and fails when the percent drops below the stored floor or a config file has no rule; the floor is a JSON value | new `tests/studio-coverage.test.mjs`, new `docs/score-studio/coverage-floor.json`, `tests/registry.json` | Code | S |
| Q2 | Literal ratchet over `src/` and `engine/`: extend the Studio literal counter so a file may not gain tunable literals | `tools/score-studio-literal-baseline.mjs`, new `tests/fixtures/game-literal-allowlist.json`, new test | Code | S |
| Q3 | Separation guard: fails when Studio or engine core code names a game kind, class, character or card id, the word `ashenspire`, or imports `src/` or `games/` outside the adapter; today's hits are a shrink-only baseline | new `tools/separation-guard.mjs`, new `tests/separation-guard.test.mjs`, new baseline JSON | Code | M |

### 0b. Kinds as data (the core of the owner's direction)

| Task | What | Files | How | Size | Needs |
| --- | --- | --- | --- | --- | --- |
| KR1 | Kind registry: load `games/<game>/studio/kinds/*.json` (source, fields, sections, tile, explorer, template, actions); express today's four kinds (card, item, deck, loadout) as kind files; output unchanged | new `studio/workspace/kinds/kindRegistry.js`, new `games/ashenspire/studio/kinds/{card,item,deck,loadout}.json`, `galleryToolbar.json`, `workspace/config/gallery.json`, `workspace/config/explorer.json` | Code | M | PK1 |
| KR2 | Generic store and save: a kind's `source` and `codec` pick the reader and writer (json list, folder of sheets, csv); a kind's `build` runs after save; replaces per-kind stores | `loadoutStore.js`, `customDecks.js`, `studio/packCardSave.js`, `studio/itemEdits.js`, `studioSaveFiles.json`, `contentEditor/fileCodecs.js` | Code | L | KR1, X5 |
| KR3 | Gallery from the registry: tiles, box art, counts and type picker read the kind file | `studio/galleryContentKinds.js`, `workspace/gallery/galleryEntries.js`, `galleryBoxTile.js`, `galleryTileParts.js`, `boxArt/boxArtRecords.js` | Code | M | KR1 |
| KR4 | Explorer and Code view from the registry | `workspace/explorer/explorerModel.js`, `explorerCommands.js`, `workspace/code/codeDocuments.js` | Code | S | KR1 |
| KR5 | Schema-driven Inspector: a kind's sections drawn by the content editor form kit; `shownWhen` on a section; card and item keep their sections as named renderers | `workspace/inspector/inspectorRedraw.js`, `studioSections.js`, `contentEditor/formKit/*`, `workspace/config/inspector.json` | Code | M | KR1 |
| KR6 | Containment rules: `games/<game>/studio/hierarchy.json`; Explorer tree view; Inspector "contains" lists with pickers; validator checks kinds; min and max are DR0's deck rules model (per record and as defaults, warnings, Errors-row jump) applied to any containment, not a new checker | new `studio/workspace/kinds/hierarchy.js`, `explorerModel.js`, new `games/ashenspire/studio/hierarchy.json` | Code | M | KR1, KR5 |
| DR0 | Done (on `feature/StudioWalkthroughBlockers`): deck rules per deck and as defaults (copy limit, rarity limits, min and max size, allowed classes), the deck rules block, the Default deck rules dialog, and the Errors-row jump. KR6 reuses it for a deck's size limits | `tools/score-studio/deckRules*.js`, `deckRules.json` | Done | - | |
| KR7 | Drag and drop over the rules: drop child on parent, drag out to unlink, forbidden drops explain why | `tileDragDrop.js`, `workspace/explorer/explorerDnd.js`, `explorerDrop.js` | Code | M | KR6 |
| KR8 | Action registry and right-click menu: create child, duplicate as variant (`extends`), convert (mapping-defined), find references, open in Code view; menu entries are data | `contextMenuHandlers.js`, `tileActionHandlers.js`, `tileRecordActions.js`, `workspace/gallery/galleryTileMenu.js`, new `studio/workspace/kinds/kindActions.js` | Code | M | KR6 |
| KR9 | Kind editor: kinds, fields, sections and containment rules are records of a built-in `kind` kind, so adding a kind or re-parenting is a Studio edit | new `games/ashenspire/studio/kinds/kind.json`, `KindEditor` sections | Studio edit once KR1 to KR8; small code for the meta-kind | M | KR8 |
| KR10 | Move to config: from a coverage `#anchor` source, write the JSON entry with a `$note`, run a codemod for safe shapes (numbers, string lists, constant tables), run the output proof, open a review branch; "Make built-in" where a module marks a value internal | new `tools/move-to-config.mjs`, new `studio/workspace/kinds/moveToConfig.js`, `tools/studio-coverage.mjs` | Code | L | KR8 |

### 0c. Game package boundary

| Task | What | Files | How | Size | Needs |
| --- | --- | --- | --- | --- | --- |
| PK1 | Manifest `studio` block (kinds, hierarchy, sections, field sets, text, adapter); Studio opens a game from it (`--game`); storage keys and schema names from the manifest id | `games/ashenspire/game.json`, `tools/score-studio/launch.mjs`, `studio/boot.js`, `cardEditorDock.js`, `customDecks.js`, `galleryZoom.js` and the other key holders | Code | M | |
| PK2 | Move the game's sections and field sets into the game package; Studio reads them by manifest path | `tools/score-studio/contentEditor/{contentEditor.json,sections,fieldSets}` to `games/ashenspire/studio/`, `contentEditor/contentConfig.js`, `coverage-rules.json` (`settings.contentEditor`) | Code (mechanical) | S | PK1 |
| PK3 | Class lists in Studio code read from data | `deckCatalog.js`, `studio/cardModel.js`, `studio/studioState.js`, `studioToolsModal.js` | Code | S | |
| PK4 | Subclass table to JSON (`classes.json` entries with `parent`) | `src/model/subclassCardGenerator.js`, `src/model/subclassCatalogExport.js`, `games/ashenspire/content/classes.json`, `tools/score-studio/subclassCatalog.js` | Code | S | |
| PK5 | Game adapter: Studio's imports of `src/` go through `games/ashenspire/studio/adapter.js`; one PR per import family (text templates, combat power and scoring, charged cost, the rest) | `tools/score-studio/**`, new adapter | Code | L total, S each | PK1 |

### 0d. Engine split and the Modules pane

| Task | What | Files | How | Size | Needs | ER |
| --- | --- | --- | --- | --- | --- | --- |
| EN1 | Kernel reads content kinds and their validators from module manifests, not by name (`enemyCards`, `enemyRelics`, `character.enemy`) | `engine/kernel/gameConfig.js`, `engine/modules/*/module.json` | Code | M | | Yes |
| EN2 | Module instances (tiers) move from `module.json` to game data | `engine/modules/enemies/module.json`, `games/ashenspire/bundles/core/bundle.json` | Code | S | EN1 | Yes |
| G1 | Modules pane, composition: one line per module, on or off, mode, replace with another module of the same contract | new section over `games/ashenspire/game.json` and `presets/core.json` | Studio edit once X5 | M | X5 | |
| G2 | Modules pane, settings: every module's settings drawn from its schema, the module default beside the game value; hook and trigger vocabularies listed | new section over `bundles/core/bundle.json` | Studio edit once X3 | L | X3, X5 | |

### 0e. Earlier enablers (unchanged)

| Task | What | Files | How | Size |
| --- | --- | --- | --- | --- |
| X1 | File-pattern sections (`fileMatch` glob) | `contentEditor/fileSections.js`, README, new test | Code | S |
| X2 | Colour field type | new `formKit/colourField.js`, `fieldRenderers.js`, `contentEditorUi.json` | Code | S |
| X3 | Schema field type from `settings.schema.json` | new `formKit/schemaFields.js`, `fieldRenderers.js` | Code | M |
| X4 | CSV table section kind | `contentSection.js`, `csvText.js`, `fileCodecs.js` | Code | M |
| X5 | Open write roots and rebuilds (`content/hud-layout/`, `engine/modules/`, `engine/mechanics/`, `games/ashenspire/studio/`) | `tools/owner/ownerTools.json`, `contentEditor/contentApi.json` | Code | S |

X6 (the old coverage gate) is folded into Q1.

Lanes: {Q1}, {Q2}, {Q3}; {PK1 then PK2, PK5}; {PK3}; {PK4}; {KR1 then KR3, KR4, KR5 then KR6 then
KR7, KR8 then KR9, KR10}; {KR2 after KR1 and X5}; {EN1 then EN2}; {X1}, {X2}, {X3 then G2},
{X4}, {X5 then G1}. KR3 to KR5 touch different folders and run together.

## Phase 1: characters, enemies, encounters and the battlefield

Replaces the old E1, E2, E4 and K1. The proof rule: every enemy's seeded fights stay byte-identical
until CM11b switches a character to built (CHARACTER-MODEL.md, section 8).

| Task | What | Files | How | Size | Needs | ER |
| --- | --- | --- | --- | --- | --- | --- |
| CM0 | Seeded replay snapshots: all 65 enemies, 5 seeds each, action log, intents, rng draws per stream, end state | new `tests/character-replay.test.mjs`, new `tools/character-replay.mjs` (coresim path), snapshot fixtures | Code | M | | Yes |
| CM1 | Character, Class, Loadout and Deck kinds with tiles, box art, sections and containment rules | `games/ashenspire/studio/kinds/*.json`, `hierarchy.json` | Studio edit once KR1 to KR9 | M | KR9 | |
| CM2 | Player character sheets: `enemy-sheets.mjs` becomes `character-sheets.mjs` for every character; `characters.json` fully generated and byte-equal | `tools/enemy-sheets.mjs`, `games/ashenspire/packs/core/characters/`, `characters.json` | Code (tool) | M | | |
| CM3 | Class records: subclasses, card pool, specials, relics and offered kits on the Class; `cardPools.json` `byClass` and `starterDeck.json` `classSpecials` become generated views | `games/ashenspire/content/classes.json`, build step, `games/ashenspire/packs/core/{cardPools,starterDeck}.json` | Code (build), then Studio edit | M | PK4, CM1 | |
| CM4 | Loadout records: relics, equipment by slot, decks; kits (`startingKits.csv`) and `defaultGear`/`defaultRelics` compile from them; output unchanged | `games/ashenspire/content/studioLoadouts.json`, `loadoutStore.json`, build step | Code (build), then Studio edit | M | CM1, CM2 | |
| CM5 | Deck records for every character; sheet `deck`, `reserve` and `ai` hints become Deck entries (weight, repeat cap, lock). Acceptance: game output unchanged, CM0 snapshots pass | `games/ashenspire/content/studioDecks.json`, `tools/character-sheets.mjs` | Code (tool), then Studio edit | M | CM0, CM2 | |
| CM6 | Moves to cards: a card twin for each of the 237 moves; `def.moves` projected from cards and entries, keyed by the old move ids; golden test equals today's moves; CM0 snapshots unchanged; every move id a saved fight references still resolves | `src/model/enemyProjection.js`, `src/model/enemyMoveSources.js`, `games/ashenspire/packs/core/enemyCards.json` | Code | L | CM0, CM5 | Yes |
| CM7 | Delete `moves` from `act*Enemies.json`; the remaining fields (HP range, art faces, exposure) move to the sheets; move ids unchanged (the CM6 resolve test passes) | `games/ashenspire/content/act*Enemies.json`, sheets | Studio edit once CM6 | M | CM6 | |
| CM8 | One combatant factory for player and enemies | `src/model/state.js`, `src/engine/runCombat.js`, `src/engine/combat.js` | Code | M | CM6 | Yes |
| CM9 | Intents from cards; plans store `cardId`. Old mid-fight saves are not read: the build wipe clears them and the title says why (lands while the dev wipe toggle is on) | `src/engine/combat.js`, `combatRoundsAdapter.js`, `enemyIntentProjection.js`, `src/model/enemyMoveCards.js`, `src/engine/save.js` | Code | M | CM8 | Yes |
| CM10 | AI policies (`weighted`, `sequence`, `scored`) and profiles; `lowHp*` and `smashIntoBlockBias` wired, neutral in Core; retreat offer, weight override, repeat-cap fallback, move cost and queue sizes become profile settings | new `src/engine/aiPolicies.js`, `src/engine/combat.js`, `combatRoundsAdapter.js`, `engine/modules/enemies/{defaults.json,settings.schema.json}`, `bundles/core/bundle.json` | Code; knobs are a Studio edit via G2 | M | CM9, G2 | Yes |
| CM11a | Piles on any combatant (draw, hand, discard, exhaust; `enemyDeck` rng stream); unused by any character, so CM0 snapshots stay byte-identical | `src/engine/cardZones.js`, `combat.js`, `combatSnapshot.js` | Code | M | CM10 | Yes |
| CM11b | Built mode, opt-in per character: the only step allowed to change a snapshot, and only for a character switched to built | `src/engine/combat.js`, `src/engine/aiPolicies.js` | Code | M | CM11a | Yes |
| CM12 | Convert scripted to built and back: a mapping-defined action; round-trip test over every character | `games/ashenspire/studio/kinds/character.json` (`actions`), mapping JSON | Studio edit once KR8 | S | KR8, CM5 | |
| CM13 | The player's run builds from Character, Class and Loadout records through the factory; run stamps `characterId`, `loadoutId`, `characterModelVersion` | `src/model/state.js` `createRunState`, `src/model/loadout/*` | Code | M | CM4, CM8 | Yes |
| CM14 | Retire the projection's `legacyMove` link and `tools/enemy-decks-convert.mjs` (there is no save reader to retire) | `src/model/enemyProjection.js`, tools | Code | S | CM13 | Yes |
| E3 | Enemy relics: the Relic kind covers `enemyRelics.json` | kind file | Studio edit once KR1 | S | KR1 | |
| E5 | Enemy intent numbers out of `src/content/enemyKnowledge.js`; section over both files | `games/ashenspire/content/balanceEnemyKnowledge.json`, `combatIntent.json` | Studio edit once KR10 (Move to config) | M | KR10 | |
| E6 | Enemy art sizes, pose clips and stance sprites to JSON; sprite preview | `src/content/enemyExpansion.js`, `enemyArt.js`, `enemyStanceSprites.js` | Studio edit once KR10; preview is code | M | KR10 | |
| E7 | Templates: each kind's `template` field, plus `games/ashenspire/templates.json` and `engine/modules/*/templates/` | kind files | Studio edit once KR1 | S | KR1, X5 | |
| B1 | Encounters section: characters with the enemy flag, weight, pool, seat, floor and target bands | new section over `games/ashenspire/content/*Encounters.json` | Studio edit once X1 | S | X1, CM1 | |
| B2 | Seats and tiers section | new section over `seats.json`, `balanceSeatTiers.json`, `balanceBossTiers.json`, `legacyActBosses.json` | Studio edit | S | | |
| B3 | Battlefield constants to config (sprite scales, spawn rows, grid, presets, themes, timings) | `src/model/advancedConfig.js`, `formationLayout.js`, `src/content/formationPositioningPresets.js`, `sceneThemes.js`, `src/ui/components/battlefieldStage.js` | Studio edit once KR10; leftovers code | M | KR10 | |
| B4 | Battlefield pane; the Play pane fights a chosen character or encounter | new sections; `studio/workspace/hosted/playPane.js` | Code (pane), sections Studio edit | L | B3, X2, X5 | |
| B5 | Encounter rules to config (no-repeat window, boss pick by seat) | `src/engine/encounters.js`, `src/engine/actmap.js`, `src/main.js` | Studio edit once KR10 | S | KR10 | Yes |

Lanes: {CM0}, {CM1 after KR9}, {CM2 then CM5 then CM6 then CM7}, {CM3}, {CM4}, then
{CM8 then CM9 then CM10 then CM11a then CM11b}, {CM12}, {CM13 then CM14}; {E3, E7}, {E5}, {E6}, {B1}, {B2},
{B3 then B4}, {B5}. CM6 to CM11b share `combat.js` and `combatRoundsAdapter.js`: one at a time.

## Phase 1R: rule builder (runs beside Phase 1)

Design: [RULE-BUILDER.md](RULE-BUILDER.md). Extends `src/engine/triggers.js`; every rule and
vocabulary is game-package data. RB2 to RB5 share `triggers.js`, `actions.js` and `formulas.js`:
one at a time.

| Task | What | Files | How | Size | Needs | ER |
| --- | --- | --- | --- | --- | --- | --- |
| RB0 | Card triggers and the card Triggers section (in flight on `feature/StudioWalkthroughBlockers`); tag rules with tag filters (in `dev`) | `src/engine/cardTriggers.js`, `triggersSection.js` | Code | M | | Yes |
| RB1 | Vocabularies to registries (events, conditions, values, operators, actions) with words, score weights and handler ids; load-time validation | new `games/ashenspire/rules/vocab/*.json`, `src/model/schemas.js`, `src/engine/triggers.js`, `tools/score-studio/studio/triggerWords.js` | Code | M | RB0, PK1 | Yes |
| RB2 | Rules on every kind (character, class, loadout carriers; module rules); `on` lists; rule ids in gate keys; `priority`, `cooldown`, `limitPerCombat`, `enabled` | `src/engine/triggers.js`, `src/engine/properties.js`, `src/engine/combatSnapshot.js` | Code | M | RB1, CM8 | Yes |
| RB3 | Condition trees: `compare`, value sources, `tagOn`, `inZone`, condition macros | `src/engine/triggers.js`, vocab files | Code once; new conditions are Studio edits | M | RB1 | Yes |
| RB4 | Expressions: `sub`, `div`, `min`, `max`, `clamp` and value sources in every amount | `src/model/formulas.js`, vocab files | Code once; new amounts are Studio edits | M | RB3 | Yes |
| RB5 | `branch`, `loop`, `emit` with custom events, action macros; caps to config | `src/engine/actions.js`, `src/engine/triggers.js`, `games/ashenspire/content/balanceCombatRules.json` | Code once; new events and macros are Studio edits | M | RB4 | Yes |
| RB6 | Scoring and card text for every block | `src/model/combatPower.js`, `triggerWords.js`, new `games/ashenspire/rules/ruleScoring.json` | Code | M | RB5 | |
| RB7 | Visual builder: the `rules` section renderer for every kind (palette, nest, wrap in AND/OR/NOT, disable, macros, live text, CP, validation) | new `studio/workspace/inspector/rules/*` | Code | L | RB1, KR5, KR7, KR8 | |
| RB8 | Test this rule in the Playtest sandbox with a seeded scenario and a fire log | `studio/sandbox.js`, `studio/workspace/hosted/playPane.js` | Code | M | RB7 | |

Lanes: {RB0 then RB1 then RB2 then RB3 then RB4 then RB5}, {RB6 after RB5}, {RB7 after KR8 and
RB1, grows with each RB step}, {RB8 after RB7}. RB2 waits for CM8 (both touch combat start).

## Phase 2: settings, menus and the descriptive UI layer

The owner decided the game reads its descriptive UI files (`engine/ui/**`,
`games/ashenspire/ui/screens/*.json`); they are not retired.

| Task | What | Files | How | Size | Needs | ER |
| --- | --- | --- | --- | --- | --- | --- |
| UI1 | Runtime reads the descriptive UI layer: a screen loader over `games/<game>/ui/screens/*.json` and `engine/ui/components/*.json`; one screen per PR after the loader; screenshots unchanged | new `src/ui/screenLoader.js`, `src/ui/screens/<screen>.js`, the screen JSON | Code (loader once), then Studio edit per screen | L total, M each | | |
| S1a | Settings rows to JSON; drawn rows identical | `src/ui/models/SettingsRowsModel.js`, `src/model/settingsSync.js`, new `settingsRows.json` | Studio edit once KR10; leftovers code | L | KR10 | |
| S1b | Settings options section | new section | Studio edit | M | S1a, X5 | |
| S2 | Settings layout to JSON and a section | `src/ui/screens/settings.js`, `AdvancedSettingsGroups.js`, `SettingsCapabilitiesModel.js` | Studio edit once KR10 | M | after S1a | |
| S3 | Title menu read from `games/ashenspire/ui/screens/title.json` | `src/ui/screens/title.js`, the screen JSON | Studio edit once UI1 loader | M | UI1 | |
| S4 | In-run menu section; tab panels and save footer to `uiContent.json` | `src/ui/components/overlay.js`, `MenuModels.js` | Studio edit once KR10 | S | KR10 | |
| S6 | UI defaults section over `balanceUi.json` | new section | Studio edit | S | | |
| S7 | Pacing presets, startup gate, undo, save slots, tooltip help, confirmation policies | new section | Studio edit | S | X5 | |

Lanes: {UI1 loader, then one lane per screen}, {S1a then S1b then S2}, {S3 after UI1}, {S4},
{S6, S7}.

## Phase 3: UI look

| Task | What | How | Size | Needs |
| --- | --- | --- | --- | --- |
| U1 | Theme pane; `content/framework/theme.json` built from `tokens.json` | Studio edit once X2; build script is code | M | X2, X5 |
| U2 | UI components folder section; card face layout as a hosted pane | Studio edit; hosted pane is code | M | X5 |
| U3 | Screens and HUD layout sections | Studio edit | S | X5, UI1 |
| U4 | Presentation folder section (animations, anchors, floaters, shake) | Studio edit | M | X5 |
| U5 | Raw colours to tokens, one PR per file (`kit.css`, `combat.css`, `ui.css`, ...) | Studio edit once KR10 handles CSS colours; else code | L total, S each | U1 |
| U6 | JS-only screen layouts to screen JSON, one PR per screen, and the inspector section order | Studio edit once UI1 | L total, M each | U3, UI1 |

## Phase 4: cards, combat rules and decks

| Task | What | How | Size | Needs |
| --- | --- | --- | --- | --- |
| C1 | Balance files section (every `balance*.json`, `$note` as hover), `actionCosts.json`, the oath block | Studio edit | M | X1 |
| C3 | Cards: class card edits saved to their source file; Variants block; base-cards pack sections | Studio edit once KR2 and KR8 (variants are `extends`) | M | KR2, KR8 |
| C4 | Card overlays and expansion tables sections | Studio edit | M | |
| C5 | Tag tree CSV sections | Studio edit | M | X4 |
| R1 | Statuses and matchup sections completed | Studio edit | S | |
| R2 | Combat rules sections (matchups, stance rules, traditions, cost growth, protection, use limits, node effects, features) | Studio edit | M | |
| R3 | Expansion status rows to `statuses.json` | Code (ER) | M | after R1 |
| R4 | Portable mechanics model defaults as rows | Studio edit once X3 | M | X3, X5 |
| D1 | Starting kits, weapon card packages, deploy targets: Deck and Loadout kinds cover them | Studio edit once CM4, CM5 | S | CM4, CM5 |

## Phase 5: map, progression and items

| Task | What | How | Size | Needs |
| --- | --- | --- | --- | --- |
| M1 | Map rules completed | Studio edit | S | |
| M2 | Act shape from `games/ashenspire/maps/act*.json`; boss place names to Wording | Code (ER), then Studio edit | M | |
| M3 | Rewards, shops and rests sections completed | Studio edit | S | |
| M4 | Progression sections (feats, relics, lessons, unlocks, class tree, mastery) | Studio edit | M | C1, X4, CM3 |
| M5 | Events and quest chains sections | Studio edit | M | |
| K2 | Outfits section with art preview | Studio edit; preview reuses KR3 box art | S | X4 |
| I1 | Items Save to `gear.json` and the equipment CSVs | Studio edit once KR2 | S | KR2 |
| I2 | Item sections (flasks, books, tokens, sigils, properties, equipment types; relic fields) | Studio edit | M | C1 |

## Phase 6: audio and text

| Task | What | How | Size | Needs |
| --- | --- | --- | --- | --- |
| A1 | Audio pane with a Play button | Studio edit; the preview is code | M | |
| A2 | Audio routing to JSON | Studio edit once KR10 | M | after B5 |
| A3 | Score parameters to JSON; scores stay code | Code | L | |
| T1 | Text sections (speakers, lore, prevention tooltips, terms) | Studio edit | S | X4 |
| T2 | Strings in JS to `uiStrings.csv`, one PR per file | Studio edit once KR10 handles strings | L total, S each | KR10 |

## What still needs code after Phase 0

Kept small on purpose. Every item's knobs are Studio-editable when it lands.

- Guards and infrastructure: Q1 to Q3, KR1 to KR10, PK1 to PK5, EN1, EN2, X1 to X5.
- Engine behaviour (ER): CM0, CM6, CM8 to CM11b, CM13, CM14, RB1 to RB5, R3, M2.
- Rule builder Studio parts: RB6 to RB8.
- Build tools: CM2 to CM5 (one-time compile steps, then Studio edits).
- Previews and panes: B4, E6 preview, A1 preview, U1 build script, U2 hosted pane, UI1 loader.
- A3 score parameters.

## Decisions needed from the owner

Settled 2026-12-05: the game reads the descriptive UI layer (UI1, S3); `lowHp*` and
`smashIntoBlockBias` are wired, neutral in Core (CM10); enemy moves become cards (CM5 to CM7); old mid-fight saves are dropped by the build wipe with a notice, not converted (CM9).

Open (defaults in CHARACTER-MODEL.md, section 14; the plan follows the default until answered):

- AI weights on the deck entry or on the character? A or B.
  - Decides the Deck kind fields (CM5).
- Every character needs a Class, or Class optional for scripted ones? A or B.
  - A adds class records for 65 enemies before CM1 lands.
- A Loadout with several decks: merged or one active? A or B.
  - Decides the pile code (CM11a).
- One player Character per class, or one Character with class picked at creation? A or B.
  - B changes creation and saves (CM13).
- Subclass as a Class with `parent`, or its own kind? A or B.
  - Decides PK4 and CM3.
- Built characters use the bias defaults 1.5, 2, 1.3, or 1 until tuned? A or B.
  - Changes how built enemies play from day one (CM11b).
- Class, Loadout and Deck files stay in `games/ashenspire/content/`, or move to `games/ashenspire/packs/core/`? A or B.
  - B fits the package rule but is a large move.

## Order at a glance

1. Phase 0: guards (Q1 to Q3) first, then the kind registry lanes and the package boundary.
2. Phase 1R (rule builder) runs beside Phase 1 from RB1.
3. Phase 1 starts with CM0 (snapshots) and the data tasks in parallel with late Phase 0; engine steps
   CM8 to CM11b run one at a time with an engine reviewer.
4. Phases 2 to 6 are mostly Studio edits and Move to config runs, many small PRs in parallel.
5. The ratchet floor rises at each phase end until 100%.
