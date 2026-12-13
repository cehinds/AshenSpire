# Score Studio coverage map

How much of AshenSpire can be configured inside Score Studio today, source by source.
The plan to reach 100% is [COVERAGE-PLAN.md](COVERAGE-PLAN.md).

## Summary

The scanner finds **1,032 distinct sources**. It scores 523 after excluding generated files
and internal contracts. Of those, 84 have full controls, 274 have partial controls and 165
have no Studio surface. The weighted scores are **42% by source** and **36% by kind**.

The new tuning forms add 197 sections over 170 files. Some files already had editors and
some have several sections, so these figures do not represent 197 newly covered sources.

## Finding a control

In Game content, search by the family and setting names below. Open **Advanced** for nested
settings such as moves, passive effects and equipment rules.

| Goal | Search for | Example |
| --- | --- | --- |
| Tune a new run | Balance | Starting resources, deck size and editing |
| Tune the game bundle | Core | Combat scaling, intent visibility, enemy turns and health |
| Change a game module | Modules | Enemy visibility, stagger, reward ranks |
| Configure runtime defaults | Engine | Enemy progression, sprite defaults, action formulas |
| Rebalance a fight | Enemies or Encounters | Move weights, roster, floor range |
| Change rewards | Progression | Card families, events, relics |
| Adjust visuals | Theme or Controls | Palette, buttons, modal sizing |
| Set screen behavior | Presentation, Screens or Scenes | Action pacing, shops, combat |
| Edit templates and rules | Rules, Cards or Combat | Base cards, trigger wording, feature ranking |
| Tune art and writing | Art or Story | Sprite landmarks, speakers, card lore |
| Author progression | World, Unlocks or Equipment | Quest chains, gear requirements, lessons |
| Tune audio | Audio | Music beds, scales, sound layers and aliases |

## Core bundle settings

The Core sections edit existing settings in this game’s core bundle. A game.json override takes
priority. Other projects using the same bundle inherit the edit unless they override it. Shared
engine defaults are outside this editor. Check the resolved profile before starting a new run.

## What the totals mean

The generated table below counts each source once. The game folder includes its content JSON.
A separate discovery rule adds only the content CSV files. A family of similar files contributes
one vote to the by-kind score. A Partial source contributes half a point, even if several sections
edit it. This measures access to sources, not the percentage of every field covered.

The scanner uses the editor’s include and template resolution. Game-relative paths using `{gameRoot}` and keyed settings paths
such as `resources.json#balanceCore` are matched to the underlying file. Coverage classifications come
from the rules file. The tuning test opens the resolved sections and exercises the real save path
on temporary copies. It never saves over game data.

Remaining gaps include runtime menu definitions, audio event routing, engine module templates,
build switches and some progression tables. The tables below describe the gaps by source.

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
- `node tools/studio-coverage.mjs --check` fails when a config source matches no rule, a rule says None for a file a Studio section edits, or the score drops below its floor. Add `--check-fresh` to detect stale tables.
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
| Settings & menus | 10 | 6 | 0 | 0 | 0 | 10 | 0% | 0% |
| Game modules | 75 | 11 | 0 | 32 | 0 | 43 | 21% | 32% |
| UI look | 78 | 15 | 2 | 64 | 0 | 12 | 44% | 37% |
| Cards | 38 | 9 | 10 | 21 | 0 | 7 | 54% | 61% |
| Combat rules & mechanics | 104 | 13 | 61 | 22 | 0 | 21 | 69% | 46% |
| Decks | 6 | 3 | 4 | 1 | 0 | 1 | 75% | 50% |
| Enemies | 87 | 8 | 1 | 74 | 0 | 12 | 44% | 25% |
| Encounters & battlefield | 26 | 8 | 1 | 15 | 0 | 10 | 33% | 31% |
| Map & progression | 27 | 8 | 0 | 18 | 0 | 9 | 33% | 25% |
| Classes & characters | 19 | 6 | 1 | 9 | 0 | 9 | 29% | 42% |
| Items & equipment | 22 | 6 | 1 | 11 | 0 | 10 | 30% | 42% |
| Audio | 22 | 5 | 2 | 3 | 0 | 17 | 16% | 40% |
| Text | 9 | 4 | 1 | 4 | 0 | 4 | 33% | 38% |
| All scored areas | 523 | 102 | 84 | 274 | 0 | 165 | 42% | 36% |

### Settings & menus

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `src/ui/models/SettingsRowsModel.js#SETTINGS_ROWS` | None: hard-coded in JS | Every Settings option, its tab, topic, default, choices and order is a JS table. | Move to content/config/ui/settings/settingsRows.json; Studio section Settings options (reorder, default, choices, shown on/off). | L |
| `src/ui/screens/settings.js#CATEGORY_ORDER`, `src/ui/screens/settings.js#ADVANCED_GROUPS`, `src/ui/models/AdvancedSettingsGroups.js#filing` (+1 more) | None: hard-coded in JS | Tabs, groups, Advanced sections, release-visible sections and per-row visibility are JS lists and regexes. | Move to content/config/ui/settings/settingsLayout.json; Studio section Settings layout (tab order, groups, visibility rules). | M |
| `src/model/settingsSync.js#DEVICE_KEYS` | None: hard-coded in JS | Which settings stay on one device is a JS list. | A deviceOnly flag per row in settingsRows.json (S1). | S |
| `src/ui/screens/title.js#menu` | None: hard-coded in JS | Title menu entries, order and labels are JS; games/ashenspire/ui/screens/title.json lists a different set and nothing reads it. | title.js reads content/config/ui/screens/title.json menu rows; Studio section Title menu (reorder, shown, label key). | M |
| `src/ui/components/overlay.js#PANELS`, `src/ui/models/MenuModels.js#footer` | None: hard-coded in JS | In-run menu tab panels and the Save Game / Save and Quit footer are JS. | Add panels and footer rows to uiContent.json; edit in the In-run menu section. | S |
| `content/framework/confirmationPolicies.json` | None: no section | Framework confirmation policies have no form. | One section per file (map editor over the file). | S |

### Game modules

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/features/features.json`, `games/ashenspire/content/features/templates.json`, `games/ashenspire/content/gameFeatures.json` (+1 more) | Partial: Game content > Rules | Selected templates and behavior defaults have controls. Other identifiers and schema definitions are left to the engine. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/game.json` | Partial: Game content > System modules and Features | Only selected switches and module flags have controls. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/modules/attribute-variance/defaults.json`, `games/ashenspire/modules/card-pools/defaults.json`, `games/ashenspire/modules/deck-training/defaults.json` (+6 more) | Partial: Game content > Modules | Individual defaults are editable. Inheritance and bundle overrides need a comparison view. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/content/settings/advanced-ui.json`, `games/ashenspire/content/settings/art.json`, `games/ashenspire/content/settings/cards.json` (+12 more) | Partial: Game content > Balance and the existing keyed settings sections | Controls edit one table in a module at a time. Deep rule branches still need dedicated forms. | Extend the form to the remaining nested settings. | M |
| `engine/modules/grid/gridConfig.json`, `engine/modules/physics-lite/physicsConfig.json`, `engine/modules/transform/transformConfig.json` | None: No section | No Studio form for component defaults. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/switches.dev.json`, `games/ashenspire/switches.json`, `games/ashenspire/switches.local.json` (+3 more) | None: No dedicated form | Build overrides are outside the game settings forms. | Compare effective switches by environment. | M |
| `games/ashenspire/presets/core.json` | None: no section | The core preset has no dedicated editor. | Modules pane: one line per module with on/off and mode. | M |
| `games/ashenspire/bundles/core/bundle.json` | Partial: Game content > Core and Stance rules | Game bundle fields are editable. Game overrides take priority, while shared engine defaults remain separate. | Compare resolved values against game overrides, pack policies and shared defaults. | L |
| `engine/modules/characters/defaults.json` | Partial: Game content > Enemy levels (enemyLevelScaling only) | Other character module defaults have no form. | Modules pane (G2). | M |
| `games/ashenspire/modules/stances/defaults.json` | Partial: Game content > Stance rules shows these as defaults | Edits land in the bundle, not here; that is the intended design. | Modules pane (G2). | S |
| `engine/modules/advanced-ui/defaults.json`, `engine/modules/animation/defaults.json`, `engine/modules/art/defaults.json` (+30 more) | None: no section | Module defaults are the base every game overrides; no form shows them. engine/modules/enemies/defaults.json ai.lowHp* and smashIntoBlockBias are declared but no runtime code reads them. | Modules pane (G2) shows each default beside the game's value; edits go to the bundle. | M |

### UI look

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/armouryUi.json`, `games/ashenspire/content/defeatedArt.json`, `games/ashenspire/content/effectScales.json` (+4 more) | Partial: Game content > Art | Artwork, placement and effect scales have controls. Asset import and new mappings require separate tools. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/studio/defaultLayout.json`, `games/ashenspire/studio/layerLocks.json` | None: No dedicated form | No source form for the default workspace and locks. | Add a layout and lock policy editor. | M |
| `content/config/ui/presentation/actionAnimations.json`, `content/config/ui/presentation/actionPacing.json`, `content/config/ui/presentation/armamentRadial.json` (+25 more) | Partial: Game content > Presentation and Hit reaction blocks | Sizing, pacing and behavior have controls. Some nested sequences and irregular lists still require JSON. | Extend the form to the remaining nested settings. | M |
| `content/config/ui/tokens.json` | Partial: Game content > Theme | Palettes have color controls, with type, layer, motion and touch settings under Advanced. Adding new themes needs further work. | Extend the form to the remaining nested settings. | M |
| `content/config/ui/components/buttons.json`, `content/config/ui/components/card.json`, `content/config/ui/components/categoryNav.json` (+15 more) | Partial: Game content > Controls | Selected dimensions and behavior have typed controls. Some nested definitions remain outside the form. | Extend the form to the remaining nested settings. | M |
| `content/config/ui/screens/armoury.json`, `content/config/ui/screens/creation.json`, `content/config/ui/screens/knowledgeDoor.json` (+3 more) | Partial: Game content > Screens | Selected dimensions and behavior have typed controls. Some nested definitions remain outside the form. | Extend the form to the remaining nested settings. | M |
| `content/config/ui/scenes/w4.json`, `content/config/ui/scenes/w4b-map.json`, `content/config/ui/scenes/w4c-dialogue.json` | Partial: Game content > Scenes | Selected dimensions and behavior have typed controls. Some nested definitions remain outside the form. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/content/uiLayoutApiConfig.json` | Partial: Game content > Engine > Layout editor | Editor spacing and limits have controls. API definitions stay separate. | Extend the form to the remaining nested settings. | M |
| `content/framework/theme.json` | None: no section | A second palette copy that has drifted from tokens.json (muted, danger). | Build it from tokens.json so the Theme pane is the one authority. | S |
| `src/content/card-layout.json` | None: edited by tools/card-layers, outside Studio | Card face geometry is edited in a separate tool. | Host the card-layers editor as a Studio pane, or a Card layout section. | M |
| `content/hud-layout/desktop.json`, `content/hud-layout/mobile.json`, `content/hud-layout/tablet.json` (+1 more) | None: filled from HUD studio exports | HUD values per form factor have no Studio form. | Folder section HUD layout (one entry per form factor, --hud-* rows). | S |
| `games/ashenspire/content/combatFeel.json` | Full: Game content > Combat feel | - | - | - |
| `content/config/ui/presentation/recipientEffects.json` | Full: Effects tab | - | - | - |
| `styles#colour literals`, `src/ui#colour literals` | None: hard-coded in CSS and JS | About 918 bare hex colours in styles/*.css (kit.css, combat.css, ui.css lead) and about 259 in src/ui JS bypass tokens.json. | Replace with var(--token) file by file (style-lint baseline only goes down); the Theme pane then reaches them. | L |
| `src/ui/screens#layout`, `src/ui/models/CombatantInspectorSections.js#INSPECTOR_SECTION_ORDER` | None: hard-coded in JS | About 17 screens (about, bestiary, reward, rest, title, settings, gameover...) keep layout and section order in JS. | One content/config/ui/screens/<screen>.json per screen (sections, order, shown), edited in the Screens section (U3). | L |

### Cards

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/cardFaceTextConfig.json`, `games/ashenspire/content/cardGeneratorConfig.json`, `games/ashenspire/content/cardPoolTagTypeDefaults.json` (+10 more) | Partial: Game content > Cards | Edit existing definitions and variants. Creating linked records still needs a dedicated workflow. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/content/cardManaPolicy.json`, `games/ashenspire/packs/core/handRules.json` | Partial: Game content > Hand and draw rules and Balance | Selected costs and hand rules are editable. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/packs/core/cards.json` | Full: Cards tab (inspector, upgrades, art, weights) and Game content > Cards | - | - | - |
| `games/ashenspire/content/cards/armamentCards.json`, `games/ashenspire/content/cards/colorlessCards.json`, `games/ashenspire/content/cards/combatExpansionNewCards.json` (+5 more) | Full: Game content > Cards: <file>; Cards tab holds edits to these back | Cards tab Save writes only core. and custom. ids. | Let File > Save route class card edits to their source file. | M |
| `games/ashenspire/packs/core/resourceVariants.json` | Partial: written by Cards tab Save | No direct form for the variants. | Cards tab: a Variants block in the inspector. | S |
| `games/ashenspire/content/scoring.json` | Full: Game content (Card types, Rarity rules, Custom tags, Card costs, Card art by tag), Weights view, Card icons view | - | - | - |
| `games/ashenspire/content/actionCosts.json` | Partial: Game content > Card limits (CARD_LIMITS only) | ACTION_COST_TABLE, COST_BUDGET, CAST_TAGS, COST_TAGS and DRAWBACK have no form. | Add entries to the Card limits section (map editors). | S |
| `games/ashenspire/content/cardExposure.csv`, `games/ashenspire/content/familyNodes.csv`, `games/ashenspire/content/nodes.csv` (+1 more) | Partial: Cards toolbar > Subclass lists dialog writes them | Only subclass membership is editable; the rest of each row is not. | CSV table section kind (X4) over each file. | M |
| `games/ashenspire/content/basicCardProfiles.csv`, `games/ashenspire/content/cardEquipmentExceptions.csv`, `games/ashenspire/content/nodeRelations.csv` (+4 more) | None: no section | The tag tree terms, variables, relations, bindings and basic card profiles have no form. | CSV table section kind (X4) over each file. | M |

### Combat rules & mechanics

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/attributeTriggersConfig.json`, `games/ashenspire/content/combatMatchups.json`, `games/ashenspire/content/derivedStatCatalog.json` (+5 more) | Partial: Game content > Combat | Existing values can be tuned. New operators and rule identifiers still need engine support. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/content/dynamicEntryHooks.json`, `games/ashenspire/content/effectGrammarConfig.json`, `games/ashenspire/content/effectLifecycleConfig.json` (+4 more) | None: No dedicated form | Grammar definitions and identifiers have no dedicated form. | Show allowed terms, usages and validation before a rename. | M |
| `games/ashenspire/content/actionFormula.json`, `games/ashenspire/content/attributeMigrationConfig.json`, `games/ashenspire/content/livePools.json` (+1 more) | Partial: Game content > Engine | Rounding, conversion, pool floors and recipe limits have controls. Registry definitions are separate. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/content/entityModifiers.json` | Partial: Game content > Progression > Entity modifiers | Derived pool stats have a list. Modifier vocabulary is separate. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/content/recipes.json` | None: No dedicated form | No registered section edits the shared recipe collection. | Add a reusable recipe catalog with references and validation. | M |
| `games/ashenspire/content/statuses.json` | Partial: Game content > Statuses (name, tooltip, feature link) and Mechanics sections | icon, stackMode, decay, tint, modifiers and thorns only in entry JSON. | Add those fields to the Statuses section. | S |
| `games/ashenspire/content/keywords.json` | Full: Game content > Keywords | - | - | - |
| `games/ashenspire/content/features/buildup/bleed.json`, `games/ashenspire/content/features/buildup/bleedResist.json`, `games/ashenspire/content/features/buildup/frost.json` (+54 more) | Full: Game content > Mechanics: <family> (values, parts, rules, saves) | - | - | - |
| `games/ashenspire/content/combatExpansionMatchups.json`, `games/ashenspire/content/fixCoreMechanics.json`, `games/ashenspire/content/mechanics/guardInteraction.json` | Partial: Game content > Invulnerability and Evade, Counter and Evade, Counter stacks, Mechanics: Guard | attack, smash, defend, evade matchups, status caps, ward and ratings blocks have no form. | Add entries for the remaining blocks. | S |
| `games/ashenspire/content/mechanics/costGrowth.json`, `games/ashenspire/content/mechanics/protection.json`, `games/ashenspire/content/mechanics/useLimit.json` | Full: Game content > Mechanics: <name> | - | - | - |
| `src/content/combatStatusRules.js#expansion statuses` | None: hard-coded in JS | Expansion status rows are derived in JS, not authored in statuses.json. | Move the rows to statuses.json; they then show in the Statuses section. | M |
| `engine/mechanics/combat.accuracy`, `engine/mechanics/combat.actionCosts`, `engine/mechanics/combat.perception` (+9 more) | None: no section | Hand-authored portable mechanics keep their tunable defaults in model.schema.json with no form. | Section Portable mechanics: model defaults as number rows; services stay reviewed JSON. | M |
| `games/ashenspire/rules/vocab/actions.json`, `games/ashenspire/rules/vocab/conditions.json`, `games/ashenspire/rules/vocab/events.json` (+2 more) | Partial: Inspector > Triggers reads the event words, picker order, presets and hidden effects | The vocabularies have no form of their own: conditions, values and operators are edited as files. | Condition picker and vocabulary words in the Inspector rule builder (RULE-BUILDER.md, RB7). | M |

### Decks

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/studioDecks.json`, `games/ashenspire/content/studioLoadouts.json`, `games/ashenspire/packs/core/cardPools.json` (+1 more) | Full: Game content > Starting decks, Card pools; Cards inspector Where it appears; Lists and Decks panes | - | - | - |
| `games/ashenspire/content/studioDeploy.json` | Partial: Deploy pane reads it | Deploy targets and merge strategy are read, not edited. | Deploy pane: a Targets block. | S |
| `games/ashenspire/content/startingKits.csv` | None: no section | Starting kits have no section. | Balance files section (C1) for balanceDeck; CSV table (X4) for startingKits; section Weapon card packages. | S |

### Enemies

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/act1Enemies.json`, `games/ashenspire/content/act2Enemies.json`, `games/ashenspire/content/act3Enemies.json` (+2 more) | Partial: Game content > Enemies, Balance and Engine | Combat attributes, move weights, effects and level ranges have controls. Adding or deleting moves still needs a dedicated workflow. | Extend the form to the remaining nested settings. | M |
| `engine/modules/enemies/templates/enemy.template.json`, `engine/modules/enemies/templates/enemyCard.template.json`, `engine/modules/enemies/templates/enemyHealCard.template.json` (+2 more) | None: no section | Templates for new enemies, enemy cards, relics and tiers cannot be edited. | Section Templates with one entry per template (shared with games/ashenspire/templates.json). | S |
| `games/ashenspire/packs/core/characters/alderMaskHarvester.json`, `games/ashenspire/packs/core/characters/ashRevenant.json`, `games/ashenspire/packs/core/characters/ashSilkWeaver.json` (+66 more) | Partial: Game content > Enemies (name, level range, attribute priority, poise max, HP override, deck) | Attributes, SP and MP floors, equipment, relics, reserve deck, per-card AI hints and behaviour (first card, phases, weaknesses, range moves, art, size, tint) only in entry JSON. | Enemy sheet form: fieldSets for stats, equipment and relics pickers, reserve deck list, AI hints per deck card, behaviour block, art preview. | M |
| `games/ashenspire/packs/core/enemyCards.json` | Full: Game content > Enemy cards | - | - | - |
| `games/ashenspire/packs/core/enemyRelics.json` | None: no section | Enemy relics and their attribute modifiers have no form. | Section Enemy relics (arrayFile template). | S |
| `src/engine/combat.js#weightedMovePick`, `src/engine/combatRoundsAdapter.js#QUEUE_MAX` | None: hard-coded in JS | Move choice rules (retreat offer, weight override, maxConsecutive fallback), MOVE_SP and queue limits are JS. | Move them to engine/modules/enemies settings (ai block); wire or drop the unread lowHp settings; Enemy AI entry in the Modules pane. | M |
| `src/content/enemyKnowledge.js#tuning` | None: no section; part hard-coded in JS | Intent reading and perception in enemyKnowledge.js remain in code. | Move enemyKnowledge numbers to games/ashenspire/content/balanceEnemyKnowledge.json; section Enemy intent over both. | M |
| `src/content/enemyExpansion.js#sizes`, `src/content/enemyArt.js#art`, `src/content/enemyStanceSprites.js#sprites` | None: no section; part hard-coded in JS | Pose selection, sprite frames and some size adjustments remain in runtime code. | Move the JS tables to JSON; section Enemy art with a sprite preview. | M |

### Encounters & battlefield

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/eventChoiceHistoryRequirements.json`, `games/ashenspire/content/eventHistoryRequirements.json`, `games/ashenspire/content/locationPresentation.json` (+3 more) | Partial: Game content > World | Region, seat and encounter settings have controls. Cross-references still need manual checks. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/content/combatBackdropOverrides.json`, `games/ashenspire/content/spriteRigOverrides.json` | None: No dedicated form | Default rules are editable separately. Per-scene overrides have no Game content form. | Add an override inspector. | M |
| `games/ashenspire/content/marchesEncounters.json`, `games/ashenspire/content/reachEncounters.json`, `games/ashenspire/content/wealdEncounters.json` | Partial: Game content > Encounters | Edit enemy lists, weight and ranges. Pool assignment and seat routing remain separate. | Extend the form to the remaining nested settings. | M |
| `content/config/ui/presentation/combatFormationModel.json`, `content/config/ui/presentation/combatPoseStates.json`, `content/config/ui/presentation/environments.json` (+3 more) | Partial: Game content > Scenes, Presentation and Engine | Base layout, sprite and backdrop values have controls. Nested animation rules still need structured editing. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/studio/fightSetups.json` | Full: Fight setups list and form; Save as Fight setup in the Playtest sandbox bar | - | - | - |
| `games/ashenspire/content/legacyActBosses.json` | None: no section | Boss mappings for legacy saves have no dedicated section. | Section Seats and tiers. | S |
| `src/model/advancedConfig.js#PRESENTATION_DEFAULTS`, `src/model/formationLayout.js#FORMATION_DEFAULTS`, `src/content/formationPositioningPresets.js#presets` (+2 more) | None: hard-coded in JS | Sprite scales, spawn rows and columns, row scales, offsets, layers, grid shape and colours, positioning presets, scene themes and stage timings are JS constants. | Move to content/config/ui/presentation/battlefield.json, read through uiConfig. | M |
| `src/engine/encounters.js#rollEncounter`, `src/engine/actmap.js#boss choice` | None: hard-coded in JS | The no-repeat window (2 encounters) and the boss pick by seat are JS rules. | Move to games/ashenspire/content/balanceEncounters.json; Balance files section. | S |

### Map & progression

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/progressionFeatUnlocks.json`, `games/ashenspire/content/progressionGearRequirements.json`, `games/ashenspire/content/progressionLessonRecipes.json` (+2 more) | Partial: Game content > Unlocks | Edit existing unlock requirements and lesson grades. Adding new records still needs a dedicated workflow. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/content/events.json`, `games/ashenspire/content/mapActShape.json`, `games/ashenspire/content/mapShapeLimits.json` (+7 more) | Partial: Game content > Balance, Engine and Progression | Selected map, reward, shop, event and progression fields have controls. Event branches and unlock logic need further work. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/packs/core/routes.json` | Partial: Game content > Map rules (19 of 31 keys) | bosses, hiddenTypes, visibleTypes, floorTypes, mapMode, fog rules, firstFloor and start refills only in entry JSON. | Add the remaining fields to Map rules. | S |
| `src/content/mapconfig.js#mapConfigs`, `games/ashenspire/maps/act1.json`, `games/ashenspire/maps/act2.json` (+1 more) | None: no section; mapconfig.js drives the shape | Runtime act configuration still lives in mapconfig.js. | Make maps/act*.json the authority read at build; section Acts with the shape fields. | M |
| `src/content/bossDestinations.js#names` | None: hard-coded in JS | Boss place names are JS. | Rows in uiStrings.csv (Wording) keyed by boss id. | S |
| `games/ashenspire/packs/core/rewards.json`, `games/ashenspire/packs/core/shops.json` | Partial: Game content > Rewards (class pools only), Shops (class filter, smith chance) | Offer counts, categories, groups, eligibility, price tables, rank-up, card copy and removal only in entry JSON. | Add the remaining fields to the Rewards and Shops sections. | S |
| `games/ashenspire/content/classMastery.csv`, `games/ashenspire/content/classTree.csv`, `games/ashenspire/content/unlocks.csv` | None: no section | Mastery, class tree and unlock CSVs have no controls. | Progression sections: Balance files (C1) for the balance files, arrayFile sections for the row files, CSV tables (X4) for the CSVs. | M |
| `games/ashenspire/content/eventChoiceIds.json` | None: no section | Choice IDs are linked to existing event history. Renaming them needs a migration. | Section Events (one entry per event, choices as lines) and Quest chains. | M |

### Classes & characters

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/attributeRules.json`, `games/ashenspire/content/characterCreation.json`, `games/ashenspire/content/classSkillFeats.json` (+4 more) | Partial: Game content > Character creation checks, Core stat rules and Progression | Only selected limits, stats, costs and descriptions have controls. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/studio/hierarchy.json`, `games/ashenspire/studio/kinds/card.json`, `games/ashenspire/studio/kinds/character.json` (+5 more) | None: Gallery, Inspector and Solution Explorer read them; no form edits them | The record kinds (fields, sections, tiles, explorer folders) and the containment rules are hand-written JSON. | Kind editor: kinds, fields, sections and containment rules as records of a kind kind. | M |
| `games/ashenspire/content/classes.json` | Partial: Cards toolbar > Subclass lists dialog | Class fields other than subclass lists have no form. | Section Classes. | S |
| `games/ashenspire/content/attributes.json` | Full: Game rules > Attributes | - | - | - |
| `games/ashenspire/content/derivedStatRules.json` | Partial: Game rules > Stat formulas | The section edits only base, perLevel, min, max and attributeBaseline. The attribute weights, byClass overrides, presentation labels, order and hints, and the defaults have no form. | Add fields to the Stat formulas section for the attribute weights, byClass rows, presentation and defaults. | S |
| `games/ashenspire/packs/core/characters.json` | None: no section | The complete character pack has no standalone editor. | Sections Player characters, Player stats, Character creation, Companions, Skill feats. | M |

### Items & equipment

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/combatExpansionEquipment.json`, `games/ashenspire/content/itemProperties.json`, `games/ashenspire/packs/core/gear.json` | Partial: Game content > Equipment | Existing modifiers and properties have controls. Assignment and dependency checks need more work. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/content/outfits.csv`, `games/ashenspire/content/weapons.csv`, `games/ashenspire/content/consumableBooks.json` (+4 more) | Partial: Game content > Flasks, Weapons, Armour and Progression | Selected descriptions, equipment and economy fields have controls. Complex effects need further work. | Extend the form to the remaining nested settings. | M |
| `engine/modules/gear/templates/gearEffectTag.template.json`, `engine/modules/gear/templates/gearItem.template.json`, `engine/modules/gear/templates/gearTypeTag.template.json` (+1 more) | None: no section | Gear item, tag and pool templates cannot be edited. | Section Templates (E7). | S |
| `games/ashenspire/content/relics.json` | Partial: Game content > Relics (name, rarity, text, flavor, passives); Items tab shows them | icon, pool and properties only in entry JSON. | Add the fields to the Relics section. | S |
| `games/ashenspire/content/itemArtLayers.json` | Full: Art and layers (item art Save) | - | - | - |
| `games/ashenspire/content/equipMods.csv`, `games/ashenspire/content/equipSlots.csv`, `games/ashenspire/content/equipTargets.csv` (+3 more) | None: Items tab shows them; no save | Item names, rarity, type, poise, range, traits, slots, grants and requirements are shown but cannot be saved. | Items tab Save: write item edits back to gear.json and the equipment CSVs (like the card Save). | L |

### Audio

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/sfxFamilyIds.json` | Partial: Game content > Audio | The family list has controls. Renaming a family does not update its references. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/content/music.json`, `games/ashenspire/content/sfxRecipes.json` | Partial: Game content > Audio | Music, layers and existing aliases have controls. Creating layers and routing events remain separate. | Extend the form to the remaining nested settings. | M |
| `games/ashenspire/content/sfxHitTiers.json`, `games/ashenspire/content/sfxVariance.json` | Full: Game content > Hit sounds, Hit sound pitch | - | - | - |
| `src/ui/audio.js#mixer`, `src/main.js#music per screen`, `src/ui/fx.js#sfx per event` | None: hard-coded in JS | Master gain, voices, fades, synth envelopes, which music plays per screen (about 9 calls) and which sound per event (about 37 calls) are JS. | Move to games/ashenspire/content/audioRouting.json (screen to bed, event to recipe, mixer numbers); edit in the Audio pane. | M |
| `music/score/_motifs.mjs`, `music/score/boss.mjs`, `music/score/combat.mjs` (+11 more) | None: authored score scripts | The soundtrack is composed in code. | Lift tempo, key, instruments and motif choice per score into JSON; the scores stay code. | L |

### Text

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/combatExpansionLore.json`, `games/ashenspire/content/eventSpeakers.json`, `games/ashenspire/content/preventionTooltips.json` (+1 more) | Partial: Game content > Story | Edit the existing lines and speakers. Adding new entries requires a separate authoring workflow. | Add contextual pickers, previews and validation for these entries. | M |
| `games/ashenspire/content/speakers.csv`, `content/framework/terms.json` | None: no section | Speaker CSV rows and framework terms have no dedicated section. | Wording-style sections (wording field type with token preview) per file. | S |
| `games/ashenspire/content/uiStrings.csv` | Full: Game content > Wording | - | - | - |
| `src/ui#copy sites`, `src/model#player text` | None: hard-coded in JS | 196 copy sites in src/ui (uistrings baseline) and roughly 400 player-facing strings in src/model and src/content are JS literals. | Move each to a uiStrings.csv row (Wording section), file by file. | L |

### Generated (edit the source)

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `engine/mechanics/index.json`, `engine/mechanics/camp_physical`, `engine/mechanics/camp_spell` (+269 more) | Generated: tools/mechanics-generate.mjs from statuses.json, features and nodes.csv | - | - | - |
| `games/ashenspire/packs/core/characters/_reference.json`, `games/ashenspire/packs/core/enemyLevelCards.json` | Generated: tools/character-sheets.mjs and tools/enemy-level-cards.mjs | - | - | - |
| `games/ashenspire/assets/catalog.summary.json`, `games/ashenspire/assets/missing.json`, `games/ashenspire/build.summary.json` (+8 more) | Generated: written by the build | - | - | - |

### Engine contracts and catalogues

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/modules/attribute-variance/module.json`, `games/ashenspire/modules/attribute-variance/settings.schema.json`, `games/ashenspire/modules/card-pools/module.json` (+124 more) | Internal: module manifest or schema | - | The schemas drive the Modules pane form (G2). | - |
| `games/ashenspire/content/features/methods.json` | Internal: method vocabulary the Mechanics rules pick from | - | - | - |
| `games/ashenspire/content/combatScaling.json`, `games/ashenspire/content/simpleCombatFlags.json` | Internal: engine vocabulary the model reads | - | The names the engine looks rules up by; the rules themselves are edited in Stat formulas and System modules. | - |
| `games/ashenspire/ui/screens/armoury.json`, `games/ashenspire/ui/screens/combat.json`, `games/ashenspire/ui/screens/creation.json` (+40 more) | Internal: validated by ui-validate.mjs; the game does not read them | They describe components and screens but drive nothing; title.json has drifted from the real menu. | Owner decision: make the runtime read them (then a Views pane) or retire them. | L |
| `engine/maps/components/boss.json`, `engine/maps/components/elite.json`, `engine/maps/components/event.json` (+5 more) | Internal: validated by maps-validate.mjs and exported by build-game | Node kind descriptions; the routes and encounter files drive play. | - | - |
| `content/framework/assets.json`, `content/framework/entities.json`, `content/framework/mechanics.json` (+40 more) | Internal: engine contract, manifest or catalogue | - | - | - |

<!-- coverage:tables:end -->
