# Mechanics inventory: what is still decided by JS

Tracked checklist, refreshed 2026-11-29 against `origin/dev`.
Goal: every rule, number, table and player-facing text lives in JSON that Score Studio edits.
Engine code only implements generic methods, templates and hooks (CODE-STYLE.md, *Data-driven*).

## How to read it

- **Status:** `[x]` done on `dev`, `[~]` in flight (owner and PR named), `[ ]` to do.
- **Maps to** (the generic piece each item becomes, never a bespoke handler):
  - `table`: a `games/ashenspire/content/balance<Name>.json` read as `balance.<name>`, plus a Studio section of fields in `tools/score-studio/contentEditor/contentEditor.json`.
  - `feature:<template>`: a feature file under `games/ashenspire/content/features/<family>/` that `extends` the template, its rules built from `methods.json` methods (named after `:`).
  - `text`: a `games/ashenspire/content/uiStrings.csv` row read through `t()`, edited in Studio Wording.
  - `vocab`: a closed list the schemas read from JSON (id sets, dropdown options).
  - `new method`: needs one generic method in the shared runner (tell feature-method-runner).
- Line numbers point at the table's first line; they drift, so search by name.
- Out of scope: closed engine vocabularies, schema keys, selectors and save versions (about 1,000 swept constants).
- Status ids and save fields are save keys and never change.

## Owners (never touch another session's family)

- Shared rule runner, defense, damage over time, modifiers JS id branches: feature-method-runner.
- Control and build-up feature files: feature-engine-defense (PR #3152).
- Modifiers and class buffs: feature-engine-modifiers.
- Save steps: save-migrations.
- Code style: codebase-style-and-data.
- Everything else: this checklist's session (JSON everywhere).

## Done families

- [x] Defense: block, ward, barrier, poise, staggered (`features/defense/`, #3061 #3090 #3101 #3094)
- [x] Modifiers: 11 files (`features/modifiers/`, #3109 #3124 #3139)
- [x] Damage over time: burn, venom, crimsonBlight, necroticBlight, regen (`features/damageOverTime/`)
- [x] Enemy levels: Studio section `enemyLevels` (`engine/modules/characters/defaults.json`)
- [~] Card SP and MP charged (#3150, #3160, in review)
- [~] Control and build-up: shock, chill, freeze, silenced, knockback, bleed, frost, insanity and resists (#3152, feature-engine-defense) → `feature:controlBase`, `feature:buildupBase`
- [x] Class buffs: own feature files (#3159)
- [~] JS id branches for defense, damage over time, modifiers (~200 sites, feature-method-runner)

## Combat rules

### Damage

- [x] src/content/combatRules.js:9 damage types: tag, physical, magicShare (12 rows) → `table` (#3175)
- [x] src/content/combatRules.js:32 magic schools: magicShare, magicType, physicalType → `table` (#3175)
- [x] src/content/combatRules.js:46 magicSplit, armour scale/cap, resistance and vulnerability caps → `table` (#3175)
- [x] src/content/combatRules.js:50 impact family/grip/delivery, fallback source, equipment families → `table` (#3175)
- [x] src/content/combatRules.js:63 dodge stamina, recovery per turn, trigger limits, stacking cap → `table` (#3175)
- [ ] src/model/fixCoreMechanics.js:124 broken x1.5, smash vs defensive 1.25/0.5, pierce 0.2 (defaults over fixCoreMechanics.json; save-pinned) → `table` (fixCoreMechanics.json only)
- [ ] src/model/cardGenerator.js:44 BLOCK_ADD, HYBRID_MAGIC_SHARE, heavy status weight, MAX_HP_COST, MAX_COST → `table`

### Accuracy

- [ ] src/engine/combatRounds/resolver.js:11 accuracy formula weights → `table`
- [ ] src/engine/combatRounds/resolver.js:15 ATTACK_TAG_ACCURACY quick +1, telegraphed -2 → `table`
- [ ] src/engine/combatRounds/resolver.js:71 SHIELD_EVASION, cloth base, dexCap → `table`
- [ ] src/content/combatRounds.js:8 EVASION_ARMOR_CSV, 6 armour rows → `table`
- [ ] src/model/d20Chance.js:8 D20_STEP 5 → `table`

### Range

- [ ] src/model/combatEngagement.js:9 RANGE_POLICY_DEFAULTS → `table`
- [ ] src/engine/combatRoundsAdapter.js:21 MOVE_SP, QUEUE_MAX, single-action queue → `table`
- [ ] src/content/combatStatusRules.js:32 prone: melee +25%, ranged -25%, evade, stand cost → `feature:statusBase` (multiplyWhileHeld, addPerStack)

### Counter

- [ ] src/content/counterReturnRules.js:4 armour materials, starter materials, enemy base evasion → `table`
- [ ] src/model/fixCoreMechanics.js:77 FIXCORE_COUNTER_DEFAULTS, reaction discount → `table` (fixCoreMechanics.json only; save-pinned)
- [ ] src/content/combatCardTraits.js:11 CARD_TRAIT_RULES (counterstrike, impact, flux, stack depth, advantage map) and TUNING_MAX → `table`
- [ ] src/model/combatTacticsRules.js:12 counter stack ceiling, trait magnitude, guard max → `table`

### Stance

- [ ] src/content/stanceRules.js:2 evasion per stack, smash/counter/sweep multipliers, ward shares, SP floors, entry protection (11 readers) → `table` (`stances.json` home)
- [ ] src/content/combatRounds.js:18 STANCE_ADVANTAGE_CSV, 10 pairs and notes → `table` + `text`
- [ ] src/model/stanceRules.js:40 spell camps, defensive family → `vocab`

### Poise and stagger

- [ ] src/model/fixCoreMechanics.js:37 FIXCORE_WEAPON_POISE_DEFAULTS → `feature:poolBase` (poise.json values; feature-method-runner)
- [ ] src/content/stanceRules.js:5 fallbackPoise, sweepReactionPoise, ward → `table`
- [ ] src/engine/brokenRule.js:16 BREAK_STATUS_IDS → `vocab` (feature-method-runner)

## Statuses

- [ ] src/content/spellDefenseRules.js:3 default Ward share 0.7 and 3 school shares → `table`
- [x] src/content/barrierPoise.js:8 reads features/defense/barrier.json
- [ ] src/content/combatStatusRules.js:45 Bleeding hook and Frozen rows → `feature:overTimeBase` (loseHpPerStack)
- [ ] src/model/statusPresentation.js:36 LEGACY_TOOLTIPS and Precision/Evade sentences → `text` (save-pinned tooltips; feature-method-runner)
- [ ] src/content/combatStatusRules.js:73 confused, slowed, entombed → `feature:statusBase` (multiplyWhileHeld, loseActionChance)
- [ ] src/content/combatStatusRules.js:34 chilledBluntPercent and interaction ids → `table`
- [ ] src/model/cardRank.js:82 STACK_CAPS burn/weak/vulnerable/frail/bleed → `table`
- [ ] src/content/combatStatusRules.js:7 recovery base/min/max/penalty, 4 profiles, 15 status thresholds (~110 values, biggest single win) → `table` (`balanceStatusRecovery.json`)
- [ ] src/content/combatStatusRules.js:31 sleep HP, ward, +10% damage; frozen action loss → `feature:controlBase` (skipTurn, takeMoreDamage)
- [ ] src/engine/combatCardTactics.js:252 ENEMY_PRESSURE status to recovery profile → `table`
- [ ] src/model/enemyWeaknessRules.js:14 weakness vocabularies, WEAKNESS_DEFAULT_AMOUNT → `vocab` + `table`
- [ ] src/content/ashenBlight.js:2 ASHEN_BLIGHT_RULES (17 importers) → `feature:meterBase`
- [ ] src/content/ashenBlight.js:9 path names, stages, feat buffs/drawbacks → `text` + `table`
- [ ] src/content/combatDefenseEffects.js:2 stance, status and proc effect maps → `table`
- [ ] src/engine/liveStats.js:27 ELEMENT_STAT_SCALING → `table`

## Cards

### Costs

- [ ] src/model/cardUpgrade.js:300 costSwap MP -1 to SP +2 and back → `table`
- [x] src/model/actionCosts.js:31 COST_CONFIG (JSON via content/actionCosts.js)
- [ ] src/content/combatExpansionCombos.js:12 EMBER_COVENANT_STACKS → `table`

### Upgrades

- [ ] src/model/cardUpgradeSteps.js:35 WEIGHTS, ~38 upgrade-kind weights → `table` (`balanceCardUpgrades.json` home)
- [ ] src/model/cardUpgradeSteps.js:52 GROUP_OF and GROUP_SHARES → `table`
- [ ] src/model/cardUpgradeSteps.js:85 RARITY_ODDS and vendor odds → `table`
- [ ] src/model/cardUpgradeSteps.js:103 UPGRADE_VENDORS multipliers → `table`
- [ ] src/model/cardUpgradeSteps.js:133 SIZE_MULT, PACKET_MIN, PLACED_AT, EASE_KINDS → `table`
- [ ] src/model/cardUpgradeSteps.js:161 UPGRADE_FAMILIES, 7 families → `table`
- [ ] src/model/cardUpgradeSteps.js:195 cantrip and engine stack caps, self debuffs, enemy buffs → `table` + `vocab`
- [ ] src/model/cardUpgrade.js:76 MAX_CARD_UPGRADES, MAX_UPGRADE_TAG_STACKS, FX_KINDS, BOOST_STATS → `table` + `vocab`
- [ ] src/model/rankUpBonus.js:10, rankUpService.js:19, state.js:88 rank-up choices and ceilings → `table`

### Traits and keywords

- [ ] src/content/traitProjection.js:17 card-id sets picking trait tiers → `table`
- [ ] src/model/cardGenerator.js:98 school and physical status pools → `table`
- [ ] src/model/subclassCardGenerator.js:11 12 subclasses, names, blurbs, card names → `table` + `text`
- [ ] src/model/cardFaceText.js:51 KEYWORDS, never-phrased statuses, rider cards → `vocab`
- [ ] src/model/cardUpgrade.js:437 DRAWBACK_TEXT regexes over English → `text`

### Limits

- [ ] src/content/deckRules.js:10 deck size, copies, reduction levels, creation pool → `table` (`balanceDeck.json` home)
- [ ] src/model/cardFaceProjection.js:7 and cardFaceBudget.js:31 face budget → `table`
- [ ] src/model/combatLimits.js:6 MAX_ENEMIES_PER_COMBAT → `table`

## Resources

- [x] src/content/resources.js:59 HUD_REFERENCE_MAX 200/20/20 → `table` (#3175)
- [x] src/content/resources.js:68 HUD bar rows → `table` (#3175)
- [x] src/content/recoveryRules.js:16 after-combat and at-rest recovery → `table` (#3175)
- [x] src/content/handRules.js:12 handRulesDefaults → `table` (#3194)
- [ ] src/model/handRules.js:58,81 draw and overflow choice lists written in JS and in Studio → `vocab`
- [x] src/content/classLevelBonuses.js:6 fromLevel, amount, class attribute → `table` (#3194)
- [x] src/content/staminaOrb.js:3 orb layout → `table` (#3194)
- [ ] src/model/statRows.js:24 stat row caps and stock bases → `table`
- [ ] src/model/startingStatConfig.js:8, attributePointPreview.js:26 TOTAL_MAX, POOL_SCALE → `table`

## Rewards

- [ ] src/model/actSeedSchedule.js:186, gameProfileRewards.js:278 rare-rank boost 0.1 (written twice) → `table`
- [ ] src/model/actSeedSchedule.js:132 NODE_TYPE_TO_VENDOR, REWARD_NODE_META → `table`
- [ ] src/model/shopKinds.js:139 SHOP_MINIMUM_FLOOR → `table` (`balanceShop.json` home)
- [ ] src/model/tierUnlocks.js:10 DEFAULT_RARITY_BONUS duplicates scoring.json tierUnlocks.rarityBonus → delete the fallback
- [ ] src/model/itemGenerator.js:20 weapon and armour trait pools → `table`
- [ ] src/model/itemGenerator.js:62 relic passive and trigger templates with English → `table` + `text`
- [ ] src/model/autoBalance.js:16 balance presets → `table`
- [ ] src/model/victoryXpPresentation.js:3 XP reveal timings → `table`
- [ ] src/model/levelup.js:210 PACE_FIGHTS, level range, curve → `table` (`balanceLevels.json` home)

## Map and run

- [ ] src/engine/actmap.js:293 remerge, fork, narrow, opening width → `table` (`mapActShape.json` home)
- [ ] src/engine/mapgen.js:14 TYPING_RETRIES → `table`
- [ ] src/model/floorplan.js:39 NODE_TYPES → `vocab`
- [ ] src/model/map/mapview.js:50 map view geometry and zoom steps → `table`
- [ ] src/model/locations.js:44 rest mana modes, service tags → `table` (`balanceRest.json` home)
- [ ] src/model/smithingRules.js:23 INERT_SMITH_SERVICES → `table`
- [ ] src/engine/saveArchive.js:12 slots, archive sizes, max age → `table` (ask save-migrations)

## Enemies

- [ ] src/content/enemyExpansion.js:2 pose clips, durations, sprite sizes, concept enemies (largest by volume) → `table`
- [ ] src/content/enemyKnowledge.js:3 read chances, perception, bestiary, 21 notes → `table`
- [ ] src/model/enemyLevelCards.js:7 LEVEL_CARD_TOP → `table`
- [ ] src/engine/combatRounds/resolver.js:118 PERCEPTION_MAX → `table`
- [ ] src/engine/combatMatchups.js:28 PREVENTED_CHANCE → `table`
- [ ] src/model/autoCombatPolicy.js:29 maneuver map, offence and defence sets → `table`
- [ ] src/ui/models/CombatSpriteScaleModel.js:10 boss and huge sprite scale → `table`
- [ ] src/model/enemyIntentKnowledge.js:4, enemyKnowledgeProfile.js:9 prediction and stage names → `text`

## Feel

- [ ] src/ui/animationPace.js:6 ANIM_SPEEDS, 3 paces (8 readers) → `table` (`combatFeel.json` home)
- [ ] src/ui/animationPace.js:15 COMBAT_TIMING → `table`
- [ ] src/ui/fx.js:433 floater, callout, stack step, shake timings → `table`
- [ ] src/ui/fx.js:651 CALLOUT_KINDS → `table`
- [ ] src/model/alternativeCardAnimation.js:80 hurt clip numbers → `table`
- [ ] src/model/combatAnimation.js:7 COMBAT_SEQUENCES → `table`
- [ ] src/content/combatEffectRules.js:2 47 card-to-effect-kind rules → `table`
- [ ] src/content/combatEffectActivation.js:2 retained and mundane lists, 4 treatments → `table`
- [ ] src/content/recipientEffectRecipes.js:8 element and status palettes → `table`
- [ ] src/content/haptics.js:28 vibration patterns and batch timings → `table`
- [ ] src/ui/components (cardInspection, hand, toast, reactionNote, intentShift, confirmationModal, stepArrivalGuard, reward) hold and toast timings → `table`
- [ ] src/ui/enemyStates.js:2 poses, aura themes and colours → `table`
- [ ] src/ui/cardArtComposition.js:10 card art elements, motifs, colours → `table`
- [ ] src/ui/components/cardTagSymbols.js:9, src/content/combatSigils.js:53 glyphs, sigil labels → `table` + `text`

## UI text (English in JS)

- [ ] src/content/combatStatusRules.js:45 15 expansion status tooltips with typed numbers → `text` with `{tokens}`
- [ ] src/content/combatExpansionCombos.js:15 8 combo cards → card JSON (pack `cards.json`)
- [ ] src/content/cards/coop.js:10 coop cards → card JSON
- [ ] src/content/aiDisclosure.js:30 AI disclosure copy → `text`
- [ ] src/content/offlinePlay.js:1 offline labels and steps → `text`
- [ ] src/model/statusPresentation.js:44 Precision and Evade fallback sentences → `text`
- [ ] src/model/fixCoreMechanics.js:445 Evade and Poise tooltip sentences → `text`
- [ ] src/model/combatLog.js:25 combat log words → `text`
- [ ] src/model/armamentTrading.js:21, gameProfileShopSales.js:73 shop refusals → `text`
- [ ] src/model/gameProfileRewards.js:735 sold out and rank-up refusals → `text`
- [ ] src/model/formationMovement.js:15 move refusals → `text`
- [ ] src/model/loadout/equipChange.js:224 equipment-in-combat refusal → `text`
- [ ] src/model/flaskActions.js:8, characterCreation.js:7 flask actions, Empty Hand → `text`
- [ ] src/model/creationBrief.js:149 channel and benefit labels → `text`
- [ ] src/model/cardGenerator.js:122, cardBonusTags.js:62 status labels, generated text → `text`
- [ ] src/model/playingCard.js:51, smashBlurb.js:19 stance and fraction words → `text`
- [ ] src/model/equipmentCard.js:28 fallback flavour, requirement sentence → `text`
- [ ] src/model/advancedConfig.js:601 BALANCE_LABELS and row labels → `text`
- [ ] src/model/prologue.js:132 prologue settings labels → `text`
- [ ] src/model/handRules.js:85 Settings row labels → `text`
- [ ] src/ui/components/tutorial.js:35, upright.js:227 tutorial and rotate copy → `text`
- [ ] src/ui/screens and ui/models scattered labels (characterSheet, MountServiceModel, CombatantInspectorSections, settings, combat, profileArchive) → `text`
- [ ] src/content/balance.js:62 balanceWords note vocabulary → `text`

## JSON without a Studio section yet

These already live in JSON but Studio cannot edit them, so they still fail the Studio gate.

- [ ] games/ashenspire/content/balance*.json: Rest, Shop, Smithing, CardUpgrades, Levels, LevelUp, Xp, Mana, Deck, Poise, Stagger, Core, Costs, Powers, Sigils, Equipment, ClassTree, ClassMastery, Skill, TagMechanics, Exposure, ArcaneExposure, Gauntlet, Endless, BossTiers, SeatTiers, Progression, ProgressionFeats, ProgressionRelics, Ui → `table` sections
- [ ] games/ashenspire/content/combatFeel.json, mapActShape.json, mapShapeLimits.json, stances.json, statuses.json, fixCoreMechanics.json → `table` sections

## Count

- Open items: 117.
- In flight: 0.
- JSON files without a Studio section: 36.
- Update these lines as each family PR lands.
