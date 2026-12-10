# Score Studio coverage map

How much of AshenSpire can be configured inside Score Studio today, source by source.
The plan to reach 100% is [COVERAGE-PLAN.md](COVERAGE-PLAN.md).

## Summary

- About a quarter of the game is editable in Studio today: 27% by source, 26% by kind.
- Cards, card rules, mechanics features, decks and wording are well covered.
- Enemies are half covered: the sheet form lacks AI, behaviour and gear, and the moves the AI actually plays have no form.
- Encounters, the battlefield and audio have no Studio surface at all.
- Settings, menus and most of the UI look live in JS, not JSON, so Studio cannot reach them yet.

The table counts every config source the game reads, plus the hard-coded JS tables that should be config.
"By source" weighs every file once.
"By kind" weighs every rule (a family of like files) once, so 60 enemy sheets weigh as much as one tokens file.

## Top 10 gaps by value

| # | Gap | Why it matters | Task |
| --- | --- | --- | --- |
| 1 | Enemy moves in `games/ashenspire/content/act*Enemies.json` have no form | The AI plays these moves and weights, not the sheet deck | E2 |
| 2 | Enemy sheet form covers 6 fields | AI hints, behaviour, phases, weaknesses, gear, relics and art are JSON only | E1 |
| 3 | Enemy AI rules are JS | Retreat offer, repeat cap fallback, move cost and queue size cannot be tuned | E4 |
| 4 | Encounters have no form | Who you fight, where and how often is not editable | B1 |
| 5 | Battlefield layout is JS plus formless JSON | Sprite scale, rows, offsets, grid, scenes and environments cannot be set | B3, B4 |
| 6 | Settings options are a JS table | Options, defaults, choices, order and visibility cannot be set | S1, S2 |
| 7 | Title menu is JS; in-run menu has no form | Menu entries and their order cannot be set | S3, S4 |
| 8 | No Modules pane | Which modules run and their settings (29 of 30 modules) cannot be set | G1, G2 |
| 9 | No Theme pane; about 1,180 raw colours in CSS and JS | Colours and themes cannot be set | U1, U5 |
| 10 | 35 balance files have no section | Core, poise, XP, levels, rewards, shop, rest and item tunables | C1 |

## How to read the tables

- **Full**: structured controls for nearly every field.
- **Partial**: some fields have controls; the rest only through the entry JSON view.
- **Raw**: only the entry JSON text (no source is in this state today).
- **None**: no Studio surface.
- **Generated** and **Internal** rows are not scored: edit the source they are built from, or they are engine contracts.
- **Size**: S is config only (a new section), M is config plus a small code change, L is a code migration.
- A source ending in `#name` is a hard-coded JS or CSS table that should become JSON.
- Task ids point at [COVERAGE-PLAN.md](COVERAGE-PLAN.md).

## Regenerate

- `node tools/studio-coverage.mjs` rewrites [coverage.json](coverage.json) and the tables below.
- `node tools/studio-coverage.mjs --check` fails when a config source matches no rule, a rule says None for a file a Studio section edits, or these files are stale.
- Rules, roots and the JS tables live in [coverage-rules.json](coverage-rules.json).
- When a task lands, change its rule's `studio`, `where` and `gap`, then regenerate.

## Not classified with certainty

- `engine/ui/**` and `games/ashenspire/ui/screens/*.json` describe components and screens, but no runtime code reads them. They are marked Internal until the owner decides (task U7).
- `engine/maps/components/*.json` and `games/ashenspire/maps/act*.json` describe node kinds and acts; `routes.json`, the encounter files and `src/content/mapconfig.js` drive play.
- `games/ashenspire/content/studioDeploy.json` is Studio's own deploy config that the game build reads; counted under Decks.
- `music/score/*.mjs` compose the soundtrack in code; counted as Audio with no surface (task A3).
- The JS tables listed come from a read of the code; others may exist. `npm run uistrings` and the style-lint baseline count the strings and colours.

## Tables

<!-- coverage:tables:start -->
| Area | Sources | Kinds | Full | Partial | Raw | None | By source | By kind |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Settings & menus | 20 | 10 | 2 | 0 | 0 | 18 | 10% | 20% |
| Game modules | 42 | 5 | 0 | 3 | 0 | 39 | 4% | 30% |
| UI look | 62 | 11 | 3 | 0 | 0 | 59 | 5% | 18% |
| Cards | 45 | 12 | 16 | 7 | 0 | 22 | 43% | 42% |
| Combat rules & mechanics | 102 | 12 | 61 | 9 | 0 | 32 | 64% | 38% |
| Decks | 8 | 3 | 4 | 1 | 0 | 3 | 56% | 50% |
| Enemies | 89 | 8 | 1 | 69 | 0 | 19 | 40% | 19% |
| Encounters & battlefield | 20 | 6 | 1 | 0 | 0 | 19 | 5% | 17% |
| Map & progression | 45 | 7 | 0 | 3 | 0 | 42 | 3% | 14% |
| Classes & characters | 25 | 8 | 2 | 2 | 0 | 21 | 12% | 38% |
| Items & equipment | 24 | 5 | 1 | 1 | 0 | 22 | 6% | 30% |
| Audio | 21 | 3 | 0 | 0 | 0 | 21 | 0% | 0% |
| Text | 9 | 3 | 1 | 0 | 0 | 8 | 11% | 33% |
| All scored areas | 512 | 93 | 92 | 95 | 0 | 325 | 27% | 27% |

### Settings & menus

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `src/ui/models/SettingsRowsModel.js#SETTINGS_ROWS` | None: hard-coded in JS | Every Settings option, its tab, topic, default, choices and order is a JS table. | Move to content/config/ui/settings/settingsRows.json; Studio section Settings options (reorder, default, choices, shown on/off). | L |
| `src/ui/screens/settings.js#CATEGORY_ORDER`, `src/ui/screens/settings.js#ADVANCED_GROUPS`, `src/ui/models/AdvancedSettingsGroups.js#filing` (+1 more) | None: hard-coded in JS | Tabs, groups, Advanced sections, release-visible sections and per-row visibility are JS lists and regexes. | Move to content/config/ui/settings/settingsLayout.json; Studio section Settings layout (tab order, groups, visibility rules). | M |
| `src/model/settingsSync.js#DEVICE_KEYS` | None: hard-coded in JS | Which settings stay on one device is a JS list. | A deviceOnly flag per row in settingsRows.json (S1). | S |
| `src/ui/screens/title.js#menu` | None: hard-coded in JS | Title menu entries, order and labels are JS; games/ashenspire/ui/screens/title.json lists a different set and nothing reads it. | title.js reads content/config/ui/screens/title.json menu rows; Studio section Title menu (reorder, shown, label key). | M |
| `src/ui/components/overlay.js#PANELS`, `src/ui/models/MenuModels.js#footer` | None: hard-coded in JS | In-run menu tab panels and the Save Game / Save and Quit footer are JS. | Add panels and footer rows to uiContent.json; edit in the In-run menu section. | S |
| `content/config/ui/presentation/uiContent.json` | None: no section | Menu tabs, quick-menu rows, bands, node types and act names have no form. | Section In-run menu (reorder rows, band, label key, control). | S |
| `games/ashenspire/content/balanceUi.json` | None: read by Studio tools only | Settings defaults and choices (audio, accents, UI scale, text size, touch flick, HUD quick settings, advanced rows) have no form. | Section UI defaults, one entry per block. | S |
| `content/config/ui/presentation/actionPacing.json`, `content/config/ui/presentation/saves.json`, `content/config/ui/presentation/settingsUndo.json` (+4 more) | None: no section | Combat pacing presets, startup gate, settings undo, save slots, tooltip help and confirmation policies have no form. | One section per file (map editor over the file). | S |
| `games/ashenspire/content/balanceDesignChoices.json` | Full: Game content > Design choices | - | - | - |
| `games/ashenspire/content/balanceSaveUpgrades.json` | Full: Game content > Saves | - | - | - |

### Game modules

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/game.json`, `games/ashenspire/presets/core.json` | None: no section | Which modules the game runs, and in which mode, has no form. | Modules pane: one line per module with on/off and mode. | M |
| `games/ashenspire/bundles/core/bundle.json` | Partial: Game content > Stance rules (modules.stances only) | Settings of the other 29 modules (turn actions, HP scale by tier, formation, intent, rewards, routes...) have no form. | Modules pane: each module's settings drawn from its settings.schema.json, module default shown beside it (defaultFrom). | L |
| `engine/modules/characters/defaults.json` | Partial: Game content > Enemy levels (enemyLevelScaling only) | Other character module defaults have no form. | Modules pane (G2). | M |
| `games/ashenspire/modules/stances/defaults.json` | Partial: Game content > Stance rules shows these as defaults | Edits land in the bundle, not here; that is the intended design. | Modules pane (G2). | S |
| `engine/modules/advanced-ui/defaults.json`, `engine/modules/animation/defaults.json`, `engine/modules/art/defaults.json` (+34 more) | None: no section | Module defaults are the base every game overrides; no form shows them. engine/modules/enemies/defaults.json ai.lowHp* and smashIntoBlockBias are declared but no runtime code reads them. | Modules pane (G2) shows each default beside the game's value; edits go to the bundle. | M |

### UI look

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `content/config/ui/tokens.json` | None: no section | The palette, the high-contrast and colour-blind themes, type scale, layers and motion have no form. | Theme pane: colour pickers per palette entry and theme, type and motion rows, live game preview. | M |
| `content/framework/theme.json` | None: no section | A second palette copy that has drifted from tokens.json (muted, danger). | Build it from tokens.json so the Theme pane is the one authority. | S |
| `content/config/ui/components/buttons.json`, `content/config/ui/components/card.json`, `content/config/ui/components/categoryNav.json` (+15 more) | None: no section | Component sizes, layers and parts (cards, modals, HUD, tooltips, buttons) have no form. | Folder section UI components (map editor per file, token picker for $var values). | M |
| `src/content/card-layout.json` | None: edited by tools/card-layers, outside Studio | Card face geometry is edited in a separate tool. | Host the card-layers editor as a Studio pane, or a Card layout section. | M |
| `content/config/ui/scenes/w4.json`, `content/config/ui/scenes/w4b-map.json`, `content/config/ui/scenes/w4c-dialogue.json` (+6 more) | None: no section | Screen and scene sizing and bands have no form. | Folder section Screens (map editor per file). | S |
| `content/hud-layout/desktop.json`, `content/hud-layout/mobile.json`, `content/hud-layout/tablet.json` (+1 more) | None: filled from HUD studio exports | HUD values per form factor have no Studio form. | Folder section HUD layout (one entry per form factor, --hud-* rows). | S |
| `games/ashenspire/content/balanceHudBars.json`, `games/ashenspire/content/balanceStaminaOrb.json` | Full: Game content > HUD bars, Stamina orb | - | - | - |
| `content/config/ui/presentation/recipientEffects.json` | Full: Effects tab | - | - | - |
| `games/ashenspire/content/armouryUi.json`, `games/ashenspire/content/combatFeel.json`, `games/ashenspire/content/effectScales.json` (+18 more) | None: no section | Animations, effect anchors and playback, floaters, screen shake and screen layouts have no form. | Folder section Presentation, with the Effects tab preview reused for timing files. | M |
| `styles#colour literals`, `src/ui#colour literals` | None: hard-coded in CSS and JS | About 918 bare hex colours in styles/*.css (kit.css, combat.css, ui.css lead) and about 259 in src/ui JS bypass tokens.json. | Replace with var(--token) file by file (style-lint baseline only goes down); the Theme pane then reaches them. | L |
| `src/ui/screens#layout`, `src/ui/models/CombatantInspectorSections.js#INSPECTOR_SECTION_ORDER` | None: hard-coded in JS | About 17 screens (about, bestiary, reward, rest, title, settings, gameover...) keep layout and section order in JS. | One content/config/ui/screens/<screen>.json per screen (sections, order, shown), edited in the Screens section (U3). | L |

### Cards

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/packs/core/cards.json` | Full: Cards tab (inspector, upgrades, art, weights) and Game content > Cards | - | - | - |
| `games/ashenspire/content/cards/armamentCards.json`, `games/ashenspire/content/cards/colorlessCards.json`, `games/ashenspire/content/cards/combatExpansionNewCards.json` (+5 more) | Full: Game content > Cards: <file>; Cards tab holds edits to these back | Cards tab Save writes only core. and custom. ids. | Let File > Save route class card edits to their source file. | M |
| `games/ashenspire/packs/core/resourceVariants.json` | Partial: written by Cards tab Save | No direct form for the variants. | Cards tab: a Variants block in the inspector. | S |
| `games/ashenspire/packs/base-cards/cards.json`, `games/ashenspire/packs/base-cards/groups.json`, `games/ashenspire/packs/base-cards/resourceVariants.json` (+1 more) | None: no section | The base-cards pack has no section. | Sections Cards: base pack (cardFile template) and Base card groups. | S |
| `games/ashenspire/templates.json` | None: read by New; no editor | The starting points for new cards, enemies and relics cannot be edited. | Section Templates (E7). | S |
| `games/ashenspire/content/balanceCardArt.json`, `games/ashenspire/content/balanceCardCharge.json`, `games/ashenspire/content/balanceCardIconRail.json` (+4 more) | Full: Game content (Card types, Rarity rules, Custom tags, Card costs, Card art by tag), Weights view, Card icons view | - | - | - |
| `games/ashenspire/content/actionCosts.json` | Partial: Game content > Card limits (CARD_LIMITS only) | ACTION_COST_TABLE, COST_BUDGET, CAST_TAGS, COST_TAGS and DRAWBACK have no form. | Add entries to the Card limits section (map editors). | S |
| `games/ashenspire/content/balanceTagMechanics.json` | Partial: Game content > Tag conflicts (identityConflicts only) | The oath block has no form. | Add an Oath entry to the section. | S |
| `games/ashenspire/content/cardExposure.csv`, `games/ashenspire/content/familyNodes.csv`, `games/ashenspire/content/nodes.csv` (+1 more) | Partial: Cards toolbar > Subclass lists dialog writes them | Only subclass membership is editable; the rest of each row is not. | CSV table section kind (X4) over each file. | M |
| `games/ashenspire/content/basicCardProfiles.csv`, `games/ashenspire/content/cardEquipmentExceptions.csv`, `games/ashenspire/content/nodeRelations.csv` (+4 more) | None: no section | The tag tree terms, variables, relations, bindings and basic card profiles have no form. | CSV table section kind (X4) over each file. | M |
| `games/ashenspire/content/balanceBlockBreakFace.json`, `games/ashenspire/content/balanceCardUpgrades.json`, `games/ashenspire/content/balanceCosts.json` (+2 more) | None: no section | Upgrade slots and offers, cost tables, mana policy, illustrated card layers and block-break face text have no form. | Balance files section (C1, generic over balance*.json) plus a Card face section for the illustrated card. | S |
| `games/ashenspire/content/combatExpansionCardOverlay.json`, `games/ashenspire/content/combatExpansionCardTables.json`, `games/ashenspire/content/combatExpansionMartialOverlay.json` (+2 more) | None: named in whereUsed only | Card overlays and expansion tables have no form. | Folder-like section Card overlays (one entry per card id, map editor). | M |

### Combat rules & mechanics

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/statuses.json` | Partial: Game content > Statuses (name, tooltip, feature link) and Mechanics sections | icon, stackMode, decay, tint, modifiers and thorns only in entry JSON. | Add those fields to the Statuses section. | S |
| `games/ashenspire/content/keywords.json` | Full: Game content > Keywords | - | - | - |
| `games/ashenspire/content/features/buildup/bleed.json`, `games/ashenspire/content/features/buildup/bleedResist.json`, `games/ashenspire/content/features/buildup/frost.json` (+54 more) | Full: Game content > Mechanics: <family> (values, parts, rules, saves) | - | - | - |
| `games/ashenspire/content/features/features.json`, `games/ashenspire/content/features/templates.json` | None: read by the Mechanics panels; no form | The feature parent and the new-feature templates have no form. | Section Feature catalogue. | S |
| `games/ashenspire/content/featureReconciler.json` | None: no section | The ranking weights and the reason templates src/model/featureReconciler.js reads are tuning values and player-facing text with no form. | A section for the reconciler ranking weights and reason templates. | S |
| `games/ashenspire/content/balanceCombatRules.json`, `games/ashenspire/content/balanceHandRules.json`, `games/ashenspire/content/balanceRecovery.json` | Full: Game content > Combat rules, Hand rules, Recovery | - | - | - |
| `games/ashenspire/content/combatExpansionMatchups.json`, `games/ashenspire/content/fixCoreMechanics.json`, `games/ashenspire/content/mechanics/guardInteraction.json` | Partial: Game content > Invulnerability and Evade, Counter and Evade, Counter stacks, Mechanics: Guard | attack, smash, defend, evade matchups, status caps, ward and ratings blocks have no form. | Add entries for the remaining blocks. | S |
| `games/ashenspire/content/balanceStanceDefense.json`, `games/ashenspire/content/balanceStanceReading.json`, `games/ashenspire/content/combatMatchups.json` (+6 more) | None: no section | Matchups, stance defense and reading, stance definitions, spell traditions, cost growth, protection, use limits and node effects have no form. | One section each (map editor; stances.json as an arrayFile with hooks in entry JSON). | M |
| `games/ashenspire/content/balanceArcaneExposure.json`, `games/ashenspire/content/balanceCore.json`, `games/ashenspire/content/balanceCounterReturn.json` (+4 more) | None: no section | Core energy and draw, exposure, poise, stagger, counter return and mana tunables have no form. | Balance files section (C1): one entry per balance*.json, number rows with the $note as hover. | S |
| `src/content/combatStatusRules.js#expansion statuses` | None: hard-coded in JS | Expansion status rows are derived in JS, not authored in statuses.json. | Move the rows to statuses.json; they then show in the Statuses section. | M |
| `engine/mechanics/combat.accuracy`, `engine/mechanics/combat.actionCosts`, `engine/mechanics/combat.perception` (+9 more) | None: no section | Hand-authored portable mechanics keep their tunable defaults in model.schema.json with no form. | Section Portable mechanics: model defaults as number rows; services stay reviewed JSON. | M |
| `games/ashenspire/rules/vocab/actions.json`, `games/ashenspire/rules/vocab/conditions.json`, `games/ashenspire/rules/vocab/events.json` (+2 more) | Partial: Inspector > Triggers reads the event words, picker order, presets and hidden effects | The vocabularies have no form of their own: conditions, values and operators are edited as files. | Condition picker and vocabulary words in the Inspector rule builder (RULE-BUILDER.md, RB7). | M |

### Decks

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/studioDecks.json`, `games/ashenspire/content/studioLoadouts.json`, `games/ashenspire/packs/core/cardPools.json` (+1 more) | Full: Game content > Starting decks, Card pools; Cards inspector Where it appears; Lists and Decks panes | - | - | - |
| `games/ashenspire/content/studioDeploy.json` | Partial: Deploy pane reads it | Deploy targets and merge strategy are read, not edited. | Deploy pane: a Targets block. | S |
| `games/ashenspire/content/balanceDeck.json`, `games/ashenspire/content/startingKits.csv`, `games/ashenspire/content/weaponCardPackages.json` | None: no section | Deck minimum and editing rules, starting kits and weapon card packages have no form. | Balance files section (C1) for balanceDeck; CSV table (X4) for startingKits; section Weapon card packages. | S |

### Enemies

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `engine/modules/enemies/templates/enemy.template.json`, `engine/modules/enemies/templates/enemyCard.template.json`, `engine/modules/enemies/templates/enemyHealCard.template.json` (+2 more) | None: no section | Templates for new enemies, enemy cards, relics and tiers cannot be edited. | Section Templates with one entry per template (shared with games/ashenspire/templates.json). | S |
| `games/ashenspire/packs/core/characters/alderMaskHarvester.json`, `games/ashenspire/packs/core/characters/ashRevenant.json`, `games/ashenspire/packs/core/characters/ashSilkWeaver.json` (+66 more) | Partial: Game content > Enemies (name, level range, attribute priority, poise max, HP override, deck) | Attributes, SP and MP floors, equipment, relics, reserve deck, per-card AI hints and behaviour (first card, phases, weaknesses, range moves, art, size, tint) only in entry JSON. | Enemy sheet form: fieldSets for stats, equipment and relics pickers, reserve deck list, AI hints per deck card, behaviour block, art preview. | M |
| `games/ashenspire/content/act1Enemies.json`, `games/ashenspire/content/act2Enemies.json`, `games/ashenspire/content/act3Enemies.json` | None: no section | The moves the AI actually plays (intent, damage, block, weight, maxConsecutive, SP, delay) and HP ranges have no form. | Section Enemy moves over the three act files (file pattern, X1): one entry per enemy, one line per move. | M |
| `games/ashenspire/packs/core/enemyCards.json` | Full: Game content > Enemy cards | - | - | - |
| `games/ashenspire/packs/core/enemyRelics.json` | None: no section | Enemy relics and their attribute modifiers have no form. | Section Enemy relics (arrayFile template). | S |
| `src/engine/combat.js#weightedMovePick`, `src/engine/combatRoundsAdapter.js#QUEUE_MAX` | None: hard-coded in JS | Move choice rules (retreat offer, weight override, maxConsecutive fallback), MOVE_SP and queue limits are JS. | Move them to engine/modules/enemies settings (ai block); wire or drop the unread lowHp settings; Enemy AI entry in the Modules pane. | M |
| `src/content/enemyKnowledge.js#tuning`, `games/ashenspire/content/combatIntent.json` | None: no section; part hard-coded in JS | Hidden-intent odds and every intent-read and perception number have no form; enemyKnowledge.js keeps them in JS. | Move enemyKnowledge numbers to games/ashenspire/content/balanceEnemyKnowledge.json; section Enemy intent over both. | M |
| `src/content/enemyExpansion.js#sizes`, `src/content/enemyArt.js#art`, `src/content/enemyStanceSprites.js#sprites` (+3 more) | None: no section; part hard-coded in JS | Enemy art scale, body landmarks and defeated art have no form; sizes, pose clips and stance sprites are JS. | Move the JS tables to JSON; section Enemy art with a sprite preview. | M |

### Encounters & battlefield

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/studio/fightSetups.json` | Full: Fight setups list and form; Save as Fight setup in the Playtest sandbox bar | - | - | - |
| `games/ashenspire/content/marchesEncounters.json`, `games/ashenspire/content/reachEncounters.json`, `games/ashenspire/content/wealdEncounters.json` | None: no section | Encounter groups (enemies, weight, pool, seat, floor band, target band) have no form. | Section Encounters over the three region files (X1), enemies picked from the Enemies section. | S |
| `games/ashenspire/content/balanceBossTiers.json`, `games/ashenspire/content/balanceSeatTiers.json`, `games/ashenspire/content/legacyActBosses.json` (+1 more) | None: no section | Seats, seat and boss tier scaling and old-save boss mapping have no form. | Section Seats and tiers. | S |
| `src/model/advancedConfig.js#PRESENTATION_DEFAULTS`, `src/model/formationLayout.js#FORMATION_DEFAULTS`, `src/content/formationPositioningPresets.js#presets` (+2 more) | None: hard-coded in JS | Sprite scales, spawn rows and columns, row scales, offsets, layers, grid shape and colours, positioning presets, scene themes and stage timings are JS constants. | Move to content/config/ui/presentation/battlefield.json, read through uiConfig. | M |
| `games/ashenspire/content/locationPresentation.json`, `content/config/ui/presentation/combatFormationModel.json`, `content/config/ui/presentation/combatPoseStates.json` (+2 more) | None: no section | Combat bands and layers, formation model, environments, pose states and which scene each node uses have no form. | Battlefield pane: these files plus battlefield.json (B3) as sections, with a live combat preview in the Play pane. | L |
| `src/engine/encounters.js#rollEncounter`, `src/engine/actmap.js#boss choice` | None: hard-coded in JS | The no-repeat window (2 encounters) and the boss pick by seat are JS rules. | Move to games/ashenspire/content/balanceEncounters.json; Balance files section. | S |

### Map & progression

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/packs/core/routes.json` | Partial: Game content > Map rules (19 of 31 keys) | bosses, hiddenTypes, visibleTypes, floorTypes, mapMode, fog rules, firstFloor and start refills only in entry JSON. | Add the remaining fields to Map rules. | S |
| `src/content/mapconfig.js#mapConfigs`, `games/ashenspire/content/mapActShape.json`, `games/ashenspire/content/mapShapeLimits.json` (+3 more) | None: no section; mapconfig.js drives the shape | Act shape (floors, columns, paths, weights) has no form; maps/act*.json describe acts but mapconfig.js drives them. | Make maps/act*.json the authority read at build; section Acts with the shape fields. | M |
| `src/content/bossDestinations.js#names` | None: hard-coded in JS | Boss place names are JS. | Rows in uiStrings.csv (Wording) keyed by boss id. | S |
| `games/ashenspire/packs/core/rewards.json`, `games/ashenspire/packs/core/shops.json` | Partial: Game content > Rewards (class pools only), Shops (class filter, smith chance) | Offer counts, categories, groups, eligibility, price tables, rank-up, card copy and removal only in entry JSON. | Add the remaining fields to the Rewards and Shops sections. | S |
| `games/ashenspire/content/balanceEndless.json`, `games/ashenspire/content/balanceGauntlet.json`, `games/ashenspire/content/balanceRest.json` (+5 more) | None: no section | Rest services, shop kinds and markets, reward and shop stock, smithing, gauntlet and endless scaling have no form. | Section Rests and shops; Balance files section (C1) for the balance files. | S |
| `games/ashenspire/content/balanceClassMastery.json`, `games/ashenspire/content/balanceClassTree.json`, `games/ashenspire/content/balanceLevelUp.json` (+19 more) | None: no section | XP, levels, level-up points, skills, class tree and mastery, feats, progression relics, lessons and unlocks have no form. | Progression sections: Balance files (C1) for the balance files, arrayFile sections for the row files, CSV tables (X4) for the CSVs. | M |
| `games/ashenspire/content/eventChoiceHistoryRequirements.json`, `games/ashenspire/content/eventChoiceIds.json`, `games/ashenspire/content/eventHistoryRequirements.json` (+2 more) | None: no section | Events, their choices and history requirements, and quest chains have no form. | Section Events (one entry per event, choices as lines) and Quest chains. | M |

### Classes & characters

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/studio/hierarchy.json`, `games/ashenspire/studio/kinds/card.json`, `games/ashenspire/studio/kinds/character.json` (+5 more) | None: Gallery, Inspector and Solution Explorer read them; no form edits them | The record kinds (fields, sections, tiles, explorer folders) and the containment rules are hand-written JSON. | Kind editor: kinds, fields, sections and containment rules as records of a kind kind. | M |
| `games/ashenspire/content/classes.json` | Partial: Cards toolbar > Subclass lists dialog | Class fields other than subclass lists have no form. | Section Classes. | S |
| `games/ashenspire/content/balanceClassLevelBonus.json` | Full: Game content > Class level bonus | - | - | - |
| `games/ashenspire/content/attributes.json` | Full: Game rules > Attributes | - | - | - |
| `games/ashenspire/content/derivedStatRules.json` | Partial: Game rules > Stat formulas | The section edits only base, perLevel, min, max and attributeBaseline. The attribute weights, byClass overrides, presentation labels, order and hints, and the defaults have no form. | Add fields to the Stat formulas section for the attribute weights, byClass rows, presentation and defaults. | S |
| `games/ashenspire/content/entityModifiers.json` | None: no section | defaults.budget (minEffects, maxEffects, maxBudget, requireDrawbackOrCondition) and benefitSignByTarget are tuning values with no form; the target, operator and tag names are engine vocabulary. | A section for the equipment budget defaults and the benefit sign per target. | S |
| `games/ashenspire/content/attributeRules.json`, `games/ashenspire/content/characterCreation.json`, `games/ashenspire/content/classSkillFeats.json` (+5 more) | None: no section | Player class rows, base stats and level growth, character creation, attribute rules, companions and skill feats have no form (enemy rows of characters.json come from the sheets). | Sections Player characters, Player stats, Character creation, Companions, Skill feats. | M |
| `games/ashenspire/content/outfits.csv`, `games/ashenspire/content/paintedOutfits.json`, `games/ashenspire/content/sharedOutfitArt.json` (+1 more) | None: no section | Outfits and painted outfit art have no form. | Section Outfits with an art preview. | S |

### Items & equipment

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `engine/modules/gear/templates/gearEffectTag.template.json`, `engine/modules/gear/templates/gearItem.template.json`, `engine/modules/gear/templates/gearTypeTag.template.json` (+1 more) | None: no section | Gear item, tag and pool templates cannot be edited. | Section Templates (E7). | S |
| `games/ashenspire/content/relics.json` | Partial: Game content > Relics (name, rarity, text, flavor, passives); Items tab shows them | icon, pool and properties only in entry JSON. | Add the fields to the Relics section. | S |
| `games/ashenspire/content/itemArtLayers.json` | Full: Art and layers (item art Save) | - | - | - |
| `games/ashenspire/content/equipMods.csv`, `games/ashenspire/content/equipSlots.csv`, `games/ashenspire/content/equipTargets.csv` (+5 more) | None: Items tab shows them; no save | Item names, rarity, type, poise, range, traits, slots, grants and requirements are shown but cannot be saved. | Items tab Save: write item edits back to gear.json and the equipment CSVs (like the card Save). | L |
| `games/ashenspire/content/balanceEquipment.json`, `games/ashenspire/content/balancePowers.json`, `games/ashenspire/content/balanceSigils.json` (+7 more) | None: no section | Flasks, books, tokens, sigils, item properties, equipment types and their balance have no form. | arrayFile sections for flasks, consumables and sigils; Balance files (C1) for the balance files. | M |

### Audio

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/music.json`, `games/ashenspire/content/sfxFamilyIds.json`, `games/ashenspire/content/sfxHitTiers.json` (+1 more) | None: no section | Music beds, gains, scales and region music, and sound recipes, families and hit tiers have no form. | Audio pane: sections over these files with a Play button per bed and recipe. | M |
| `src/ui/audio.js#mixer`, `src/main.js#music per screen`, `src/ui/fx.js#sfx per event` | None: hard-coded in JS | Master gain, voices, fades, synth envelopes, which music plays per screen (about 9 calls) and which sound per event (about 37 calls) are JS. | Move to games/ashenspire/content/audioRouting.json (screen to bed, event to recipe, mixer numbers); edit in the Audio pane. | M |
| `music/score/_motifs.mjs`, `music/score/boss.mjs`, `music/score/combat.mjs` (+11 more) | None: authored score scripts | The soundtrack is composed in code. | Lift tempo, key, instruments and motif choice per score into JSON; the scores stay code. | L |

### Text

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/combatExpansionLore.json`, `games/ashenspire/content/eventSpeakers.json`, `games/ashenspire/content/preventionTooltips.json` (+3 more) | None: no section | Speakers, event speakers, lore, prevention tooltips and framework terms have no form. | Wording-style sections (wording field type with token preview) per file. | S |
| `games/ashenspire/content/uiStrings.csv` | Full: Game content > Wording | - | - | - |
| `src/ui#copy sites`, `src/model#player text` | None: hard-coded in JS | 196 copy sites in src/ui (uistrings baseline) and roughly 400 player-facing strings in src/model and src/content are JS literals. | Move each to a uiStrings.csv row (Wording section), file by file. | L |

### Generated (edit the source)

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `engine/mechanics/index.json`, `engine/mechanics/camp_physical`, `engine/mechanics/camp_spell` (+267 more) | Generated: tools/mechanics-generate.mjs from statuses.json, features and nodes.csv | - | - | - |
| `games/ashenspire/packs/core/characters/_reference.json`, `games/ashenspire/packs/core/enemyLevelCards.json` | Generated: tools/character-sheets.mjs and tools/enemy-level-cards.mjs | - | - | - |
| `games/ashenspire/assets/catalog.summary.json`, `games/ashenspire/assets/missing.json`, `games/ashenspire/build.summary.json` (+7 more) | Generated: written by the build | - | - | - |

### Engine contracts and catalogues

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `engine/modules/advanced-ui/module.json`, `engine/modules/advanced-ui/settings.schema.json`, `engine/modules/animation/module.json` (+76 more) | Internal: module manifest or schema | - | The schemas drive the Modules pane form (G2). | - |
| `games/ashenspire/content/features/methods.json` | Internal: method vocabulary the Mechanics rules pick from | - | - | - |
| `games/ashenspire/content/combatScaling.json`, `games/ashenspire/content/simpleCombatFlags.json` | Internal: engine vocabulary the model reads | - | The names the engine looks rules up by; the rules themselves are edited in Stat formulas and System modules. | - |
| `games/ashenspire/ui/screens/armoury.json`, `games/ashenspire/ui/screens/combat.json`, `games/ashenspire/ui/screens/creation.json` (+40 more) | Internal: validated by ui-validate.mjs; the game does not read them | They describe components and screens but drive nothing; title.json has drifted from the real menu. | Owner decision: make the runtime read them (then a Views pane) or retire them. | L |
| `engine/maps/components/boss.json`, `engine/maps/components/elite.json`, `engine/maps/components/event.json` (+5 more) | Internal: validated by maps-validate.mjs and exported by build-game | Node kind descriptions; the routes and encounter files drive play. | - | - |
| `content/framework/assets.json`, `content/framework/entities.json`, `content/framework/mechanics.json` (+22 more) | Internal: engine contract, manifest or catalogue | - | - | - |

<!-- coverage:tables:end -->
