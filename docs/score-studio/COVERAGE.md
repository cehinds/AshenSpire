# Score Studio coverage map

How much of AshenSpire can be configured inside Score Studio today, source by source.
The [coverage plan](COVERAGE-PLAN.md) describes the original work breakdown.

## Summary

The inventory contains **1,072 distinct sources**. Of those, **562 sources in 108 families**
are scored. All have a structured editing path through Studio. The remaining 510 entries are
generated artifacts or internal contracts. Multiple game systems can share a file, and an
individual mechanic can use several files. The [file catalog](settings-sources/catalog.json)
contains **538 backing documents**. The game and engine still implement the underlying
algorithms, handlers and renderers in code.

Start in [All settings](WORKBENCH-GUIDE.md#all-settings). The dedicated editors and 197
additional tuning sections remain available when you want more context around a change.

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
engine defaults are available in All settings and can affect multiple projects. Check the resolved profile before starting a new run.

## What the totals mean

The generated table below counts each source once. The game folder includes its content JSON.
A separate discovery rule adds only the content CSV files. A family of similar files contributes
one vote to the by-kind score. A Partial source contributes half a point, even if several sections
edit it. This measures access to sources, not the percentage of every field covered.

The scanner resolves editor templates and keyed paths to physical files. It joins game source
anchors to their configured files through [reviewed mappings](settings-sources/). It checks
the content service allowlist, strict write policy, document reader and file-specific validators.
The original classification for each dedicated editor is retained in the specialized field
of [coverage.json](coverage.json). A library entry without a working binding cannot raise the
score. A single uncovered scored entry keeps the result under 100%.

Run `node --test tests/settings-library.test.mjs` to exercise every catalog file on temporary
copies, including typed changes, undo, redo, validation, saving and readback. This measures
editor access. Gameplay, UI, audio and replay tests remain separate checks.

## How to read the tables

- **Full**: structured controls for nearly every field.
- **Partial**: some fields have controls; the rest only through the entry JSON view.
- **Raw**: only the entry JSON text (no source is in this state today).
- **None**: no Studio surface.
- **Generated** and **Internal** rows are not scored: edit the source they are built from, or they are engine contracts.
- **Size**: S is config only (a new section), M is config plus a small code change, L is a code migration.
- A source ending in `#name` identifies a code or style feature. The targets field lists its configuration files.
- Task ids point at [COVERAGE-PLAN.md](COVERAGE-PLAN.md).

## Regenerate

- `node tools/studio-coverage.mjs` rewrites [coverage.json](coverage.json), the All settings catalog and the tables below.
- `node tools/studio-coverage.mjs --check` fails when a config source matches no rule, a rule says None for a file a Studio section edits, or the score drops below its floor. Add `--check-fresh` to detect stale tables.
- Rules, roots and the JS tables live in [coverage-rules.json](coverage-rules.json).
- When an implementation moves, update its mapping and validate the real consumer before regenerating.

## Boundaries

- `engine/ui/**` and `games/ashenspire/ui/screens/*.json` describe components and screens, but no runtime code reads them. They are marked Internal until the owner decides (task U7).
- `engine/maps/components/*.json` and `games/ashenspire/maps/act*.json` describe node kinds and acts; `routes.json`, the encounter files and `src/content/mapconfig.js` drive play.
- `games/ashenspire/content/studioDeploy.json` is Studio's own deploy config that the game build reads; counted under Decks.
- Score arrangements are editable. Rendering and shipping audio are separate operations.
- The JS tables listed come from a read of the code; others may exist. `npm run uistrings` and the style-lint baseline count the strings and colours.

## Tables

<!-- coverage:tables:start -->
| Area | Sources | Kinds | Full | Partial | Raw | None | By source | By kind |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Settings & menus | 18 | 7 | 18 | 0 | 0 | 0 | 100% | 100% |
| Game modules | 75 | 11 | 75 | 0 | 0 | 0 | 100% | 100% |
| UI look | 80 | 16 | 80 | 0 | 0 | 0 | 100% | 100% |
| Cards | 38 | 9 | 38 | 0 | 0 | 0 | 100% | 100% |
| Combat rules & mechanics | 117 | 14 | 117 | 0 | 0 | 0 | 100% | 100% |
| Decks | 6 | 3 | 6 | 0 | 0 | 0 | 100% | 100% |
| Enemies | 87 | 8 | 87 | 0 | 0 | 0 | 100% | 100% |
| Encounters & battlefield | 26 | 8 | 26 | 0 | 0 | 0 | 100% | 100% |
| Map & progression | 27 | 8 | 27 | 0 | 0 | 0 | 100% | 100% |
| Classes & characters | 19 | 6 | 19 | 0 | 0 | 0 | 100% | 100% |
| Items & equipment | 22 | 6 | 22 | 0 | 0 | 0 | 100% | 100% |
| Audio | 37 | 7 | 37 | 0 | 0 | 0 | 100% | 100% |
| Text | 10 | 5 | 10 | 0 | 0 | 0 | 100% | 100% |
| All scored areas | 562 | 108 | 562 | 0 | 0 | 0 | 100% | 100% |

### Settings & menus

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/ui/settings/availability.json`, `games/ashenspire/ui/settings/deviceKeys.json`, `games/ashenspire/ui/settings/groups.json` (+5 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `src/ui/models/SettingsRowsModel.js#SETTINGS_ROWS` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | L |
| `src/ui/screens/settings.js#CATEGORY_ORDER`, `src/ui/screens/settings.js#ADVANCED_GROUPS`, `src/ui/models/AdvancedSettingsGroups.js#filing` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `src/model/settingsSync.js#DEVICE_KEYS` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `src/ui/screens/title.js#menu` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `src/ui/components/overlay.js#PANELS`, `src/ui/models/MenuModels.js#footer` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `content/framework/confirmationPolicies.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |

### Game modules

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/features/features.json`, `games/ashenspire/content/features/templates.json`, `games/ashenspire/content/gameFeatures.json` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/game.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/modules/attribute-variance/defaults.json`, `games/ashenspire/modules/card-pools/defaults.json`, `games/ashenspire/modules/deck-training/defaults.json` (+6 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/settings/advanced-ui.json`, `games/ashenspire/content/settings/art.json`, `games/ashenspire/content/settings/cards.json` (+12 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `engine/modules/grid/gridConfig.json`, `engine/modules/physics-lite/physicsConfig.json`, `engine/modules/transform/transformConfig.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/switches.dev.json`, `games/ashenspire/switches.json`, `games/ashenspire/switches.local.json` (+3 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/presets/core.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/bundles/core/bundle.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | L |
| `engine/modules/characters/defaults.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/modules/stances/defaults.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `engine/modules/advanced-ui/defaults.json`, `engine/modules/animation/defaults.json`, `engine/modules/art/defaults.json` (+30 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |

### UI look

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `src/content/styleColors.json`, `src/content/uiColors.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/armouryUi.json`, `games/ashenspire/content/defeatedArt.json`, `games/ashenspire/content/effectScales.json` (+4 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/studio/defaultLayout.json`, `games/ashenspire/studio/layerLocks.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/config/ui/presentation/actionAnimations.json`, `content/config/ui/presentation/actionPacing.json`, `content/config/ui/presentation/armamentRadial.json` (+25 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/config/ui/tokens.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/config/ui/components/buttons.json`, `content/config/ui/components/card.json`, `content/config/ui/components/categoryNav.json` (+15 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/config/ui/screens/armoury.json`, `content/config/ui/screens/creation.json`, `content/config/ui/screens/knowledgeDoor.json` (+3 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/config/ui/scenes/w4.json`, `content/config/ui/scenes/w4b-map.json`, `content/config/ui/scenes/w4c-dialogue.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/uiLayoutApiConfig.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/framework/theme.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `src/content/card-layout.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/hud-layout/desktop.json`, `content/hud-layout/mobile.json`, `content/hud-layout/tablet.json` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/combatFeel.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `content/config/ui/presentation/recipientEffects.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `styles#colour literals`, `src/ui#colour literals` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | L |
| `src/ui/screens#layout`, `src/ui/models/CombatantInspectorSections.js#INSPECTOR_SECTION_ORDER` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | L |

### Cards

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/cardFaceTextConfig.json`, `games/ashenspire/content/cardGeneratorConfig.json`, `games/ashenspire/content/cardPoolTagTypeDefaults.json` (+10 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/cardManaPolicy.json`, `games/ashenspire/packs/core/handRules.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/packs/core/cards.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/cards/armamentCards.json`, `games/ashenspire/content/cards/colorlessCards.json`, `games/ashenspire/content/cards/combatExpansionNewCards.json` (+5 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/packs/core/resourceVariants.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/scoring.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/actionCosts.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/cardExposure.csv`, `games/ashenspire/content/familyNodes.csv`, `games/ashenspire/content/nodes.csv` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/basicCardProfiles.csv`, `games/ashenspire/content/cardEquipmentExceptions.csv`, `games/ashenspire/content/nodeRelations.csv` (+4 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |

### Combat rules & mechanics

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/tuning/actShapes.json`, `games/ashenspire/tuning/battlefield.json`, `games/ashenspire/tuning/bossLocations.json` (+10 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/attributeTriggersConfig.json`, `games/ashenspire/content/combatMatchups.json`, `games/ashenspire/content/derivedStatCatalog.json` (+5 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/dynamicEntryHooks.json`, `games/ashenspire/content/effectGrammarConfig.json`, `games/ashenspire/content/effectLifecycleConfig.json` (+4 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/actionFormula.json`, `games/ashenspire/content/attributeMigrationConfig.json`, `games/ashenspire/content/livePools.json` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/entityModifiers.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/recipes.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/statuses.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/keywords.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/features/buildup/bleed.json`, `games/ashenspire/content/features/buildup/bleedResist.json`, `games/ashenspire/content/features/buildup/frost.json` (+54 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/combatExpansionMatchups.json`, `games/ashenspire/content/fixCoreMechanics.json`, `games/ashenspire/content/mechanics/guardInteraction.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/mechanics/costGrowth.json`, `games/ashenspire/content/mechanics/protection.json`, `games/ashenspire/content/mechanics/useLimit.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `src/content/combatStatusRules.js#expansion statuses` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `engine/mechanics/combat.accuracy`, `engine/mechanics/combat.actionCosts`, `engine/mechanics/combat.perception` (+9 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/rules/vocab/actions.json`, `games/ashenspire/rules/vocab/conditions.json`, `games/ashenspire/rules/vocab/events.json` (+2 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |

### Decks

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/studioDecks.json`, `games/ashenspire/content/studioLoadouts.json`, `games/ashenspire/packs/core/cardPools.json` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/studioDeploy.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/startingKits.csv` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |

### Enemies

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/act1Enemies.json`, `games/ashenspire/content/act2Enemies.json`, `games/ashenspire/content/act3Enemies.json` (+2 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `engine/modules/enemies/templates/enemy.template.json`, `engine/modules/enemies/templates/enemyCard.template.json`, `engine/modules/enemies/templates/enemyHealCard.template.json` (+2 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/packs/core/characters/alderMaskHarvester.json`, `games/ashenspire/packs/core/characters/ashRevenant.json`, `games/ashenspire/packs/core/characters/ashSilkWeaver.json` (+66 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/packs/core/enemyCards.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/packs/core/enemyRelics.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `src/engine/combat.js#weightedMovePick`, `src/engine/combatRoundsAdapter.js#QUEUE_MAX` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `src/content/enemyKnowledge.js#tuning` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `src/content/enemyExpansion.js#sizes`, `src/content/enemyArt.js#art`, `src/content/enemyStanceSprites.js#sprites` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |

### Encounters & battlefield

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/eventChoiceHistoryRequirements.json`, `games/ashenspire/content/eventHistoryRequirements.json`, `games/ashenspire/content/locationPresentation.json` (+3 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/combatBackdropOverrides.json`, `games/ashenspire/content/spriteRigOverrides.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/marchesEncounters.json`, `games/ashenspire/content/reachEncounters.json`, `games/ashenspire/content/wealdEncounters.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `content/config/ui/presentation/combatFormationModel.json`, `content/config/ui/presentation/combatPoseStates.json`, `content/config/ui/presentation/environments.json` (+3 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/studio/fightSetups.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/legacyActBosses.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `src/model/advancedConfig.js#PRESENTATION_DEFAULTS`, `src/model/formationLayout.js#FORMATION_DEFAULTS`, `src/content/formationPositioningPresets.js#presets` (+2 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `src/engine/encounters.js#rollEncounter`, `src/engine/actmap.js#boss choice` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |

### Map & progression

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/progressionFeatUnlocks.json`, `games/ashenspire/content/progressionGearRequirements.json`, `games/ashenspire/content/progressionLessonRecipes.json` (+2 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/events.json`, `games/ashenspire/content/mapActShape.json`, `games/ashenspire/content/mapShapeLimits.json` (+7 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/packs/core/routes.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `src/content/mapconfig.js#mapConfigs`, `games/ashenspire/maps/act1.json`, `games/ashenspire/maps/act2.json` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `src/content/bossDestinations.js#names` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/packs/core/rewards.json`, `games/ashenspire/packs/core/shops.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/classMastery.csv`, `games/ashenspire/content/classTree.csv`, `games/ashenspire/content/unlocks.csv` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/eventChoiceIds.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |

### Classes & characters

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/attributeRules.json`, `games/ashenspire/content/characterCreation.json`, `games/ashenspire/content/classSkillFeats.json` (+4 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/studio/hierarchy.json`, `games/ashenspire/studio/kinds/card.json`, `games/ashenspire/studio/kinds/character.json` (+5 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/classes.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/attributes.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/derivedStatRules.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/packs/core/characters.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |

### Items & equipment

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/content/combatExpansionEquipment.json`, `games/ashenspire/content/itemProperties.json`, `games/ashenspire/packs/core/gear.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/outfits.csv`, `games/ashenspire/content/weapons.csv`, `games/ashenspire/content/consumableBooks.json` (+4 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `engine/modules/gear/templates/gearEffectTag.template.json`, `engine/modules/gear/templates/gearItem.template.json`, `engine/modules/gear/templates/gearTypeTag.template.json` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/relics.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/itemArtLayers.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/equipMods.csv`, `games/ashenspire/content/equipSlots.csv`, `games/ashenspire/content/equipTargets.csv` (+3 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | L |

### Audio

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `src/content/audioRouting.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `music/score/_motifs.json`, `music/score/boss.json`, `music/score/combat.json` (+11 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/sfxFamilyIds.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/music.json`, `games/ashenspire/content/sfxRecipes.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/sfxHitTiers.json`, `games/ashenspire/content/sfxVariance.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `src/ui/audio.js#mixer`, `src/main.js#music per screen`, `src/ui/fx.js#sfx per event` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `music/score/_motifs.mjs`, `music/score/boss.mjs`, `music/score/combat.mjs` (+11 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | L |

### Text

| Source | Studio today | Gap | Proposed surface | Size |
| --- | --- | --- | --- | --- |
| `games/ashenspire/ui/wording.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `games/ashenspire/content/combatExpansionLore.json`, `games/ashenspire/content/eventSpeakers.json`, `games/ashenspire/content/preventionTooltips.json` (+1 more) | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | M |
| `games/ashenspire/content/speakers.csv`, `content/framework/terms.json` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | S |
| `games/ashenspire/content/uiStrings.csv` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | - |
| `src/ui#copy sites`, `src/model#player text` | Full: All settings | - | Open All settings to browse fields or search by path. Review changes before saving. | L |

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
| `content/framework/assets.json`, `content/framework/entities.json`, `content/framework/mechanics.json` (+41 more) | Internal: engine contract, manifest or catalogue | - | - | - |

<!-- coverage:tables:end -->
