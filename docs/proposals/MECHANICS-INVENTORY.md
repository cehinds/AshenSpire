# Mechanics inventory (2026-11-28)

Every feature that is split across files or named directly in JS.

## Totals

- **79 features:** 76 statuses, 15 statuses defined only in JS, 3 stances, 5 keywords,
  about 25 mechanics, about 12 tag families.
- **About 950 JS sites** branch on a feature id (`=== 'ward'`, `case 'ward':`, `stacks.ward`).
- **About 470 more** branch on a tag literal (`'maneuver:smash'`, `'camp:spell'`, `'fx:heal'`).
- **About 25 JS tables** are keyed by status id.
- **English written in JS:** hundreds of sentences (Poise alone about 135, Ward about 60).

## Worst offenders (JS id sites)

- counter 102
- attack about 100
- ward 61, plus 60 sentences in JS
- block 50
- evade 47
- poise 41, plus 135 sentences; `gameProfileCombat.js` mentions it 210 times
- ranged 37
- sweep 36
- smash 32
- staggered 30
- exhaust 20
- precision 19
- barrier 18

## The framework that already exists

- `engine/mechanics/<id>/`: 279 folders, one per status and tag. Each has:
  - `mechanic.json`: id, label, description, family
  - `model.schema.json`: the state it owns, with tunable defaults
  - `interface.json`: its commands, events and queries
  - `service.json`: its rules, as JSON ops run by `engine/runtime`
  - `cases.json`: behaviour examples that are run as tests
  - `guide.md`: what it does, in 3 to 6 lines
- **Status:** 15 portable (rules fully in JSON), 191 legacy (rules still in JS), 73 data only.
  - Ward is legacy: its folder is a stub and its rules live in `src/engine/actions.js`.
- `engine/modules/<name>/defaults.json`: 39 modules with `enabled` flags
  (stagger, stances, defenses, reactions, formation and others).

## JS tables to move to JSON

- `src/content/combatStatusRules.js`: 15 statuses and their rules table.
- `src/content/combatDefenseEffects.js`, `recipientEffectRecipes.js`, `combatEffectRules.js`.
- `src/content/stanceRules.js`, `counterReturnRules.js`, `combatCardTraits.js`, `spellDefenseRules.js`.
- `src/content/barrierPoise.js`, `ashenBlight.js`, `combatRules.js`, `recoveryRules.js`, `resources.js`.
- `src/content/balance.js` `balanceWords.effects` (English per status).
- UI lists: `ui/buffFeedback.js`, `ui/enemyStates.js`, `ui/fx.js` `STATUS_WORDS`,
  `ui/cardArtComposition.js`, `ui/components/cardTagSymbols.js`.
- `src/model/statusPresentation.js` `LEGACY_TOOLTIPS`; `src/model/cardUpgradeSteps.js` fx list.

## Blockers to respect

- **Status ids are save keys:** `entity.statuses[<id>]`, `wardHp`, `persistentWard`. Never rename an id.
- **Save pins:** `game.lock.json` hashes `fixCoreMechanics.json`, `src/model/fixCoreMechanics.js`
  and `engine/mechanics/index.json`. Moving them needs a hash re-pin and a compatibility path.
- **Old tooltips** are part of old-save pins (`LEGACY_TOOLTIPS`).
- **Ward has two switches that disagree:** `ward.enabled: false` but `ward.routing: "hpBuffer"` is read.
