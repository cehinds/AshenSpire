# Score Studio Features

A feature is something a player can reach: a screen, a menu entry, a rule, a content area.
The owner's goal: turn each one on or off in Score Studio and configure it, so a test project can
be "main menu and one fight, everything else off".

This survey is the source of `games/ashenspire/content/gameFeatures.json`. A test keeps the two
in step (`tests/game-features-registry.test.mjs`).

Not the same thing as the card-mechanic "features" under `games/ashenspire/content/features/`
(`featureCatalog`). Those are rule templates; these are the game's switchable parts, so the
code says `gameFeatures`.

## What controls each thing today

| Kind | Where it lives today | How a feature switches it |
| --- | --- | --- |
| Screens and flow | `games/ashenspire/game.json` `scenes` and `transitions` (data; `runtime.flow` is still `main`) | `scenes` leave the graph; links into them pass through or drop |
| Scene modules | `scenes.<id>.modules` | `modules` leave every scene list |
| Rule switches | module settings read by `src/model/simpleCombatFlags.js` (`stagger.poise`, `stats.combatRatings`, `stances.builtInBenefits`, `stances.sameStanceDiscount`) | `flags` set the setting to its `off` value |
| Title entries | `src/ui/screens/title.js` `data-title-action` | `menuActions` hide the entry |
| Studio sections | `tools/score-studio/contentEditor/contentEditor.json` section ids | `sections` hide while the feature is off |
| Content files | `games/ashenspire/content/`, `packs/core/` | `files` keep their data; validators skip them |
| Validators | `src/model/validate.js` `collectContentProblems` | `validators` skip while the feature is off |

## Features

| Feature | Scenes | Modules | Switch | Sections | Validators |
| --- | --- | --- | --- | --- | --- |
| Main menu (`title`) | title | | title entries New, Settings, Exit | | |
| Combat (`combat`, locked) | combat | cards, enemies, intent | always on | cards, enemies, fight setups, combat rules and more | |
| Character creation | creation | class-selection | scene | Character creation checks | |
| Card draft | draft | card-pools | scene | Card pools | |
| Prologue | prologue | | scene | | |
| Map, routes and seats | map | routes | scene | Map rules, Content checks | seatProblems, mapBalanceProblems |
| Events | event | | scene | | |
| Quests | | | | | questProblems |
| Dialogue and speakers | | | | | |
| Rewards | reward | rewards, reward-ranks | scene | Rewards | rewardScheduleProblems |
| Shops | shop | shops | scene | Shops | |
| Rest sites | rest | rest, heal-rules | scene | Recovery | |
| Flasks and healing | | | | Flasks | |
| Progression and unlocks | | progression, deck-training | | Class unlocks, Class level bonus, Saves | progressionProblems, SaveUpgradePolicyProblems, classTreeProblems |
| Run end screen | gameOver | | scene | | |
| Armoury and equipment | armoury | equipment, gear | scene | Weapons, Armour | equipmentProblems |
| Weapon arts | | | `equipment.weaponArts` | | |
| Weapon type defaults | | | `gear.weaponTypeDefaults` | | |
| Default enemy weakness | | | project overlay build | | |
| Deck screen | deck | | scene | | |
| Stances | | stances | | Stance rules | |
| Stance benefits | | | `stances.builtInBenefits`, `stances.sameStanceDiscount` | | |
| Poise and stagger | | stagger | `stagger.poise` | | |
| Combat ratings | | | `stats.combatRatings` | | |
| Statuses | | statuses | | Statuses, Keywords | |
| Companions | | | | | |
| Relics | | | | Relics | |
| Quick start | | | transition title.quickStartDraft | | |
| Continue and load | | | title.continue and the resume transitions | | |
| Compendium and history | | | title entries | | |
| Enemy attribute variance | | attribute-variance | | | |
| Enemy relics | | enemy-relics | | | |
| Enemy readouts | | enemy-visibility | | | |
| Posture | | posture | | | |

## Rules of the registry

- Every `games/ashenspire/modules/*` module belongs to a feature.
- Every scene of `game.json` belongs to a feature.
- A scene that leaves the graph hands its incoming links to its `passThrough` transition, so
  character creation off sends New game to whatever creation led to. A link with no way on drops.
- A feature can require others (`requires`); switching one off while another needs it is a
  confirm that lists the dependents, and switching it off switches them off too.
- Switching off hides sections and skips validators; it never deletes data.

## Start modes

`campaign` is the full flow. `singleFight` sends New game to the combat scene with a configured
player character and enemy character, and a win or a loss back to the main menu.
Both live in the registry's `startModes`; the choice and the fight are in `game.json`
`features.startMode` and `features.singleFight`.

## What is not wired to the runtime yet

`runtime.flow` is `main`, so `src/main.js` still drives the screens. The scene graph, flags,
title entries and validation read the features; the single-fight opening is a graph and config
the Playtest "Start in a fight" path can read, and `main.js` follows it only for the title
entries and the module flags.
