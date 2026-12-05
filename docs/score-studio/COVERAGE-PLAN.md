# Score Studio coverage plan: build the whole game in Studio

The owner's goal: every setting, option, menu, colour, component, view, battlefield, enemy behaviour,
enemy stat, starting card and mechanic is set in Score Studio.
Today about a quarter is (27% by source, 26% by kind); the map is [COVERAGE.md](COVERAGE.md).

Phases are ordered by owner value: enemies and the battlefield first, then settings, menus and
modules, then the look, then the rest. Each task is one pull request into `dev`, sized for a coder
agent. Task ids match the `task` column of [coverage-rules.json](coverage-rules.json).

## Every task, done means

- The values reach Studio through the content editor pattern first: a section file in
  `tools/score-studio/contentEditor/sections/<id>.json`, one `$include` line in `contentEditor.json`,
  field sets in `fieldSets/`, words in `contentEditorUi.json` (studio-extend skill, step 1).
- A JS-to-JSON move proves the game output is unchanged before and after (CODE-STYLE.md).
- A node test edits one value on a temp copy and saves only that value (studio-extend, step 3).
- The task's rule in `coverage-rules.json` moves to its new status; `node tools/studio-coverage.mjs`
  regenerates `coverage.json` and the COVERAGE.md tables; `--check` passes.
- Visible changes go through sandbox QA with 1280x800 and 390x844 screenshots (CLAUDE.md).
- Code follows CODE-STYLE.md; pass it and the studio-edit and studio-extend skills into the brief.

## Shared files and merge order

- `contentEditor.json`: each new section adds one `$include` line. Two tasks conflict only on that
  line; keep both.
- `tests/registry.json`: rerun `npm run tests:registry` after a merge instead of hand-merging.
- `content/source/uiStrings.csv`: new label rows append; keep both sides.
- `tools/style-lint-baseline.json` and `tools/uistrings-baseline.json`: rewrite with the tool's
  `--write-baseline` after a merge.
- Tasks that share a code file are marked "after" below and run one after the other.

## Phase 0: enablers (all parallel, start now)

| Task | What | Files | Size |
| --- | --- | --- | --- |
| X1 | File-pattern sections: `filesIn` plus `fileMatch` (a glob), so one section spans `balance*.json` or `act*Enemies.json` | `contentEditor/fileSections.js`, `contentEditor/README.md`, new `tests/content-editor-file-match.test.mjs` | S |
| X2 | Colour field type (picker plus hex text, token names allowed) | new `contentEditor/formKit/colourField.js`, `contentEditor/fieldRenderers.js`, `contentEditorUi.json`, README | S |
| X3 | Schema field type: draw fields from a `settings.schema.json` (type, enum, min, max, description as hover) | new `contentEditor/formKit/schemaFields.js`, `fieldRenderers.js`, `contentEditorUi.json`, README | M |
| X4 | CSV table section kind for any CSV (rows by id, one line per column), reusing the Wording codec | `contentEditor/contentSection.js`, `csvText.js`, `fileCodecs.js`, README, new test | M |
| X5 | Open write roots and rebuilds: `content/hud-layout/`, `engine/modules/` and authored `engine/mechanics/` become editable; saves run config-build, tokens-css, hud-layout-css, game-config and enemy-sheets | `tools/owner/ownerTools.json`, `contentEditor/contentApi.json` (`rebuild.rules`), `tests/owner-tools.test.mjs` | S |
| X6 | Coverage gate: a test runs `node tools/studio-coverage.mjs --check`, so a new config file fails CI until it has a rule | new `tests/studio-coverage.test.mjs`, `tests/registry.json` | S |

## Phase 1: enemies, encounters and the battlefield

| Task | What | Files | Size | Needs |
| --- | --- | --- | --- | --- |
| E1 | Enemy sheet form: attributes, SP and MP floors, equipment and relic pickers, reserve deck, AI hints per deck card, behaviour (first card, phases, weaknesses, range moves), art, size, tint | move the inline `enemies` section to `sections/enemies.json`; new `fieldSets/enemyStats.json`, `enemyBehaviour.json`, `enemyAiHints.json` | M | X5 |
| E2 | Enemy moves section: one entry per enemy, one line per move (intent, damage, block, weight, max in a row, SP, delay), HP range | new `sections/enemyMoves.json`, `fieldSets/enemyMove.json` over `content/source/act*Enemies.json` | M | X1 |
| E3 | Enemy relics section | new `sections/enemyRelics.json` over `packs/core/enemyRelics.json` | S | |
| E4 | Enemy AI rules to config: retreat offer, weight override, repeat-cap fallback, move cost, queue sizes; wire or drop the unread `lowHp*` settings | `src/engine/combat.js`, `src/engine/combatRoundsAdapter.js`, `engine/modules/enemies/defaults.json`, `settings.schema.json`, `bundles/core/bundle.json`; new `sections/enemyAi.json` | M | X5 |
| E5 | Enemy intent: move the intent-read and perception numbers out of JS; one section over both files | `src/content/enemyKnowledge.js`, new `content/source/balanceEnemyKnowledge.json`, `src/content/balance.js`; new `sections/enemyIntent.json` (also `combatIntent.json`) | M | |
| E6 | Enemy art: move sizes, pose clips and stance sprites to JSON; section with a sprite preview | `src/content/enemyExpansion.js`, `enemyArt.js`, `enemyStanceSprites.js`, new `content/source/enemyPresentation.json`; new `sections/enemyArt.json` | M | |
| E7 | Templates section for new cards, enemies, relics and gear | new `sections/templates.json` over `games/ashenspire/templates.json` and `engine/modules/{enemies,gear}/templates/` | S | X5 |
| B1 | Encounters section: enemies picked from the Enemies section, weight, pool, seat, floor band, target band | new `sections/encounters.json` over `content/source/*Encounters.json` | S | X1 |
| B2 | Seats and tiers section | new `sections/seats.json` over `seats.json`, `balanceSeatTiers.json`, `balanceBossTiers.json`, `legacyActBosses.json` | S | |
| B3 | Battlefield constants to config: sprite scales, spawn rows and columns, row scales, offsets, layers, grid shape and colours, positioning presets, scene themes, stage timings | `src/model/advancedConfig.js`, `src/model/formationLayout.js`, `src/content/formationPositioningPresets.js`, `src/content/sceneThemes.js`, `src/ui/components/battlefieldStage.js`, new `content/config/ui/presentation/battlefield.json` | M | |
| B4 | Battlefield pane: sections over the combat scene, formation model, environments, pose states, node scenes and `battlefield.json`; the Play pane opens a chosen fight as a live preview | new `sections/battlefield*.json`; `studio/workspace/hosted/playPane.js` | L | B3, X2, X5 |
| B5 | Encounter rules to config: the no-repeat window and the boss pick by seat | `src/engine/encounters.js`, `src/engine/actmap.js`, `src/main.js`, new `content/source/balanceEncounters.json` | S | |

Parallel lanes: {E1, E3, E7}, {E2, B1} after X1, {E4}, {E5}, {E6}, {B2}, {B3 then B4}, {B5}.
E4 and B5 touch different engine files; B5 is the only one touching `src/main.js` in this phase.

## Phase 2: settings, menus and game modules

| Task | What | Files | Size | Needs |
| --- | --- | --- | --- | --- |
| S1a | Settings rows to JSON: every option's id, tab, topic, default, choices, order, device-only flag; prove the drawn rows are identical | `src/ui/models/SettingsRowsModel.js`, `src/model/settingsSync.js`, new `content/config/ui/settings/settingsRows.json` | L | |
| S1b | Settings options section: reorder, default, choices, shown on or off | new `sections/settingsOptions.json` | M | S1a, X5 |
| S2 | Settings layout to JSON and a section: tab order, groups, Advanced sections, release-visible sections, visibility rules | `src/ui/screens/settings.js`, `src/ui/models/AdvancedSettingsGroups.js`, `src/ui/models/SettingsCapabilitiesModel.js`, new `content/config/ui/settings/settingsLayout.json`, `sections/settingsLayout.json` | M | after S1a |
| S3 | Title menu from JSON: entries, order, shown, label key; align or retire the unread `games/ashenspire/ui/screens/title.json` | `src/ui/screens/title.js`, new `content/config/ui/screens/title.json`, `sections/titleMenu.json` | M | U7 decision |
| S4 | In-run menu section, with the tab panels and the save footer moved into `uiContent.json` | `src/ui/components/overlay.js`, `src/ui/models/MenuModels.js`, `content/config/ui/presentation/uiContent.json`, new `sections/inRunMenu.json` | S | |
| S6 | UI defaults section over `balanceUi.json` (audio, accents, UI scale, text size, touch, HUD quick settings) | new `sections/uiDefaults.json` | S | |
| S7 | One section each for pacing presets, startup gate, settings undo, save slots, tooltip help and confirmation policies | new `sections/presentationSettings.json`; `confirmationPolicies.json` also needs `content/framework/` in X5 | S | X5 |
| G1 | Modules pane, composition: one line per module with on or off and mode | new `sections/modules.json` over `games/ashenspire/game.json` and `presets/core.json` | M | |
| G2 | Modules pane, settings: every module's bundle settings drawn from its schema, the module default shown beside it | new `sections/moduleSettings.json` over `bundles/core/bundle.json` | L | X3, X5 |

Parallel lanes: {S1a then S1b then S2}, {S3}, {S4}, {S6, S7}, {G1 then G2}.

## Phase 3: UI look

| Task | What | Files | Size | Needs |
| --- | --- | --- | --- | --- |
| U1 | Theme pane: palette, high-contrast and colour-blind themes, type scale, motion; build `content/framework/theme.json` from `tokens.json` so they never drift | new `sections/theme.json`; `tools/framework-data-build.mjs`, `content/framework/theme.json` | M | X2, X5 |
| U2 | UI components folder section (sizes, layers, parts; token picker for `$var`); card face layout as a hosted pane | new `sections/uiComponents.json`; `studio/workspace/hosted/toolPanes.js` for `tools/card-layers` | M | X5 |
| U3 | Screens and HUD layout sections | new `sections/screens.json`, `sections/hudLayout.json` | S | X5 |
| U4 | Presentation folder section (animations, effect anchors and playback, floaters, screen shake), reusing the Effects tab preview for timing files | new `sections/presentation.json` | M | X5 |
| U5 | Raw colours to tokens, one PR per file: `kit.css`, `combat.css`, `ui.css`, `player-polish.css`, `prologue.css`, `illustrated-cards.css`, `corrupted-cards.css`, `map.css`, then `src/ui/assets.js`, `cardArtComposition.js`, `proceduralCardArt.js`, `fx.js` | that file, `content/config/ui/tokens.json`, `tools/style-lint-baseline.json` | L total, S each | U1 |
| U6 | JS-only screen layouts to JSON, one PR per screen (reward, rest, gameover, about, bestiary, history, settings, title...) and the inspector section order | `src/ui/screens/<screen>.js`, new `content/config/ui/screens/<screen>.json`; `src/ui/models/CombatantInspectorSections.js` | L total, M each | U3 |
| U7 | Owner decision on the descriptive UI layer (`engine/ui/**`, `games/ashenspire/ui/screens/*.json`): drive the runtime from it, or retire it | decision first; then a plan of its own | L | |

Parallel lanes: every U5 file is its own lane; every U6 screen is its own lane.

## Phase 4: cards, combat rules and decks

| Task | What | Files | Size | Needs |
| --- | --- | --- | --- | --- |
| C1 | Balance files section: one entry per `content/source/balance*.json`, number rows with the `$note` as hover; plus the rest of `actionCosts.json` and the oath block | new `sections/balanceFiles.json`; `sections/cardLimits.json`, `contentEditor.json` (identityConflicts) | M | X1 |
| C3 | Cards: route class card edits to their source file on File > Save; a Variants block; base-cards pack sections | `tools/score-studio-save.mjs`, `tools/score-studio/studioSaveFiles.json`, `studio/packCardSave.js`, `studio/workspace/inspector/` (new variants section), new `sections/baseCards.json` | M | |
| C4 | Card overlays and expansion tables sections | new `sections/cardOverlays.json` | M | |
| C5 | Tag tree CSV sections (nodes, terms, variables, relations, bindings, families, profiles) | new `sections/tagTree.json` | M | X4 |
| R1 | Statuses and matchup sections completed (icon, stack mode, decay, tint, modifiers; status caps, ward, ratings) | `contentEditor.json` (statuses), `sections/preventionRules.json`, `sections/counterStacks.json` | S | |
| R2 | Combat rules sections: matchups, stance defense and reading, stance definitions, spell traditions, cost growth, protection, use limits, node effects, feature catalogue | new `sections/combatRules*.json` | M | |
| R3 | Expansion status rows to `statuses.json` | `src/content/combatStatusRules.js`, `content/source/statuses.json`, `tools/mechanics-generate.mjs` | M | after R1 |
| R4 | Portable mechanics: model defaults as number rows | new `sections/portableMechanics.json` over authored `engine/mechanics/*/model.schema.json` | M | X5 |
| D1 | Decks: starting kits CSV, weapon card packages, deploy targets | new `sections/deckSources.json`; `studio/deployPane.js` | S | X4 |

Parallel lanes: {C1}, {C3}, {C4}, {C5}, {R1 then R3}, {R2}, {R4}, {D1}.

## Phase 5: map, progression, classes and items

| Task | What | Files | Size | Needs |
| --- | --- | --- | --- | --- |
| M1 | Map rules completed (bosses, hidden and visible types, floor types, map mode, fog rules) | `contentEditor.json` (mapRules) | S | |
| M2 | Act shape from JSON: `games/ashenspire/maps/act*.json` becomes the authority; boss place names to Wording | `src/content/mapconfig.js`, `games/ashenspire/maps/act*.json`, `content/source/mapActShape.json`, `src/content/bossDestinations.js`, `uiStrings.csv`; new `sections/acts.json` | M | |
| M3 | Rewards, shops and rests sections completed | `contentEditor.json` (rewardRules, shopRules), new `sections/rests.json`, `sections/shopKinds.json` | S | |
| M4 | Progression sections: feats, relics, lessons, unlock rows, class tree and mastery | new `sections/progression*.json` | M | C1, X4 |
| M5 | Events and quest chains sections | new `sections/events.json`, `sections/questChains.json` | M | |
| K1 | Classes and characters: player characters, player stats and growth, creation, attributes, derived stats, companions, skill feats | new `sections/classes*.json` | M | |
| K2 | Outfits section with art preview | new `sections/outfits.json` | S | X4 |
| I1 | Items tab Save: write item edits back to `gear.json` and the equipment CSVs, like the card Save | `studio/itemEdits.js`, `itemInspector.js`, `tools/score-studio-save.mjs`, new `tools/score-studio-pack-items.mjs`, `studioSaveFiles.json` | L | |
| I2 | Item sections: flasks, books, tokens, sigils, properties, equipment types; relic fields completed | new `sections/items*.json`; `contentEditor.json` (relics) | M | C1 |

Parallel lanes: every task here is its own lane, except M1, M3 and I2 share `contentEditor.json` lines.

## Phase 6: audio and text

| Task | What | Files | Size | Needs |
| --- | --- | --- | --- | --- |
| A1 | Audio pane: music beds, gains, scales, region music, sound recipes, families and hit tiers, with a Play button | new `sections/audio.json`; new `studio/workspace/hosted/audioPreview.js` | M | |
| A2 | Audio routing to JSON: screen to bed, event to recipe, mixer numbers | `src/ui/audio.js`, `src/main.js`, `src/ui/fx.js`, new `content/source/audioRouting.json` | M | after B5 (`src/main.js`) |
| A3 | Score parameters to JSON (tempo, key, instruments, motif per score); the scores stay code | `music/score/*.mjs`, new `content/source/musicScores.json` | L | |
| T1 | Text sections with the wording field: speakers, event speakers, lore, prevention tooltips, terms | new `sections/text*.json` | S | X4 |
| T2 | Strings in JS to `uiStrings.csv`, one PR per file (customize.js, offlinePlay.js, profileNotice.js, settings.js, input.js, prologue.js, advancedConfig.js...) | that file, `uiStrings.csv`, `tools/uistrings-baseline.json` | L total, S each | |

## Decisions needed from the owner

- Make the game read `engine/ui/**` and `games/ashenspire/ui/screens/*.json`, or retire them? A or B.
  - Blocks U7 and the shape of S3 (title menu).
- Enemy AI settings `lowHp*` and `smashIntoBlockBias` are declared but unread: wire them or drop them?
  - Decides part of E4.
- Should enemy moves stay in `act*Enemies.json`, or move into the enemy sheets? Stay or move.
  - E2 edits them where they are; moving them is a separate code task.

## Order at a glance

1. Phase 0 enablers, all at once.
2. Phase 1 (enemies, encounters, battlefield) and Phase 2 (settings, menus, modules) in parallel lanes.
3. C1 early in Phase 4: one section lifts 35 balance files across five areas.
4. Phase 3 colour and screen migrations run as many small PRs in the background.
5. Phases 5 and 6 fill the rest; X6 keeps new config from slipping past Studio.
