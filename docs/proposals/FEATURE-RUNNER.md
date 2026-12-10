# Feature runner

A feature's rules decide what it does in a fight.
Score Studio edits those rules in `games/ashenspire/content/features/<family>/<id>.json`.
No per-feature JS is needed.

## Target shape

The engine is a catalog of generic methods, templates and hook points, each with a JSON parameter list.
Studio reads that catalog to build its dropdowns and forms.
Rules, cards, effects and features are compositions of those pieces, written as JSON by Studio.
Game code changes only to add a new generic method, template or hook point.

## The catalog Studio reads

| File | What it holds | What Studio builds from it |
|---|---|---|
| `games/ashenspire/content/features/methods.json` `methods` | Each method: `kind`, `label`, `sentence`, `params` (name to param type), `compiles` | The step dropdown, one input per param, the rule sentence |
| `methods.json` `paramTypes` | What each param type accepts (number, featureId, modelField, entity, quantity) | Number box, feature dropdown, field dropdown or fixed list |
| `methods.json` `entities`, `quantities` | Who a step happens to; the numbers a modifier changes | Fixed lists |
| `games/ashenspire/content/features/features.json` `events` | Every event a rule can start on, with its words | The rule's "when" dropdown |
| `features.json` `families`, `runner` | Family folders and labels; which families run on their rules | Mechanics sections; the family switch |
| `games/ashenspire/content/features/templates.json` | Feature starting points (`extends`) | New |
| `engine/runtime/ops.json` | Every op an effect can use, with its params | The ops a `compiles.hook` names |

A method's `compiles` says what a step becomes in play:

- `{"hook": {...}}`: an ops.json effect added to the rule's status hook.
- `{"if": {...}}`: a predicate; the rule's hook runs only when it holds; several join under `runner.conditionAll`.
- `{"field": name, "value": ...}`: one status field the generic engine reads, such as `decay` or `fluxPerTurn`.
- Templates fill `{statusId}` and the step's own settings, such as `{amount}` or `{turns}`.

## How it works

- One module: `src/model/features/featureRunner.js` (`runner.code` in features.json names it for the engine export).
- It runs inside `ProjectFeatureParts` (`featureCatalog.js`), the one path a feature part takes to the game, the build and every tool.
- For a family on the runner it drops the part's hand-written `hooks`, `decay` and `fluxPerTurn` and writes the compiled ones.
- Compiled hooks run through the existing interpreter (`fireOwnerHooks` and `emitEvent` in `src/engine/triggers.js`, ops in `src/engine/actions.js`).
- There is no second interpreter.
- Hook order is rule order, so saved `triggerState` keys stay the same.
- A family on the runner whose part still hand-writes a runner field is a blocking catalog mistake (`runnerHandWritten`), shown in Studio.

## The switch

- `features.json` `runner.families.<family>`: `true` runs the family on its rules; `false` keeps its `legacyCode`.
- `runner.part`: the part the runner writes (`status`).
- `runner.fieldDefaults`: a field's value when no step sets it (`decay` is `none`).
- `runner.conditionAll`: the predicate that joins several conditions.

## Moving a family

1. Add `compiles` to every method its rules use.
2. Add the family to `parityFamilies` in `tests/fixtures/feature-runner-cases.json`.
3. Make the parity tests pass: rows from rules alone deep-equal the hand-written rows, and seeded fights play the same.
4. Switch the family on, delete the hand-written fields and `legacyCode`, and move it to `runnerFamilies` with its expected rows.
5. Prove `node tools/coresim.mjs --class all --runs 6 --records --json` prints the same JSON before and after.

## Status

- damageOverTime runs on the runner (#3169).
- Its generated status rows are deep equal to the old ones, and coresim prints byte-identical JSON before and after.
- Rule edits in JSON alone change play: tests drop Burn's `loseHpPerStack` and `fadeByDecay` steps and raise its `drainWard` amount.
- modifiers and defense differ only in `decay`, because their `loseStacks` and turn-end steps do not compile yet.
- classBuffs has hand-written hooks whose rules do not compile yet.

## Method map

"Runner" says whether the rule already drives play.

| Method | Features | Real code today | When | Runner |
|---|---|---|---|---|
| loseHpPerStack | burn, venom, crimsonBlight, necroticBlight | hook op `loseHp` | owner turn-start hooks | compiles (hook) |
| healPerStack | regen | hook op `heal` | owner turn-start hooks | compiles (hook) |
| drainWard | burn, crimsonBlight | `fluxPerTurn` in triggers.js `fireOwnerHooks`, reaction rules 2 only | start of owner hooks | compiles (field) |
| fadeByDecay | burn, venom, fireVulnerable, frail, vulnerable, weak | `decay: perTurnEnd` in statuses.js | turn start (Core) or turn end | compiles (field) |
| countDownTurns | crimsonBlight | `decay: {duration}` in statuses.js | turn start (Core) or turn end | compiles (field) |
| restartTurns | crimsonBlight | applyStatus refreshes a duration | status apply | engine default |
| explodeChance | burn | elementIdentity.js `ElementTurnStart`, reads the coreElement part | element turn start | not yet |
| addPercentPerStack | burn, fireVulnerable | elementReceiptStages.js | damage receipt | not yet |
| loseStacks | barrier, staggered, ward, precision, multiHit, prepared, reach | featureValues.js `TurnStartStackLosses`, statuses.js | turn start (Core) | turn start only; turn-end rules are never read |
| loseAllStacks | none | statuses.js `removeStatus` | none | unused |
| stackPool | ward | stackPool.js | status apply | not yet |
| applyStatus | poise, staggered | actions.js `fixCoreStagger` | Poise break | not yet |
| loseStamina | staggered | actions.js `fixCoreStagger` | Poise break | not yet |
| skipTurn | none | actions.js `staggerEnemy` | enemy turn | unused |
| raiseMaximum | barrier | combatRatings.js `barrierPoiseBonus` (reads ratingsRules) | rating read | not yet |
| takeMoreDamage | none | actions.js `getMult` | attack | unused |
| addPerStack | strength, dexterity, precision | statuses.js `getAdd`; stanceHit.js for precision | attack, block gain, roll | not yet |
| multiplyWhileHeld | frail, vulnerable, weak | statuses.js `getMult`; Core uses its own factors | attack, block gain | not yet |
| raiseByGrant | magicVulnerable | actions.js `computeAttackDamage` | attack | not yet |
| repeatAttack | multiHit | gearEffects.js `GearStatusRules` | card resolve | not yet |
| ignoreRetreat | reach | gearEffects.js | card resolve | not yet |
| empowerNextPayoff | prepared | card content (`hasStatus` then `removeStatus`) | card effect | not yet |
| block, wardHp, wardPoise, stancePoise, weaponPoiseDrain, standardPoiseAfterWard, standardSplit | block, ward, poise | gameProfileCombat.js `PROTECTION_STAGE_HANDLERS` | damage pipeline | generic already; the order is JSON |

## What still forces a game-code edit

- A modifier channel: `addPerStack`, `multiplyWhileHeld`, `raiseByGrant` and `takeMoreDamage` are read by named JS call sites, not by a compiled field.
- Turn-end `loseStacks` rules: nothing reads them.
- Element effects: `explodeChance` and `addPercentPerStack` read Burn's coreElement part in elementIdentity.js and elementReceiptStages.js.
- Poise break and Stagger: `applyStatus` and `loseStamina` run inside actions.js `fixCoreStagger`.
- Stack pools: Ward's `stackPool` is JS in stackPool.js.
- Barrier's `raiseMaximum` reads ratingsRules, not the feature value.
- Card-resolve effects: `repeatAttack` and `ignoreRetreat` live in gearEffects.js.
- Trigger gates `once` and `limitPerTurn` have no `compiles` kind yet.
- Wrong `runs` pointers in methods.json: loseStamina, applyStatus, raiseMaximum, takeMoreDamage, addPerStack (precision), ignoreRetreat, empowerNextPayoff.
- `legacyCode` names a symbol that does not exist: prepared, vulnerable.
- Core's vulnerable and weak factors ignore the feature's own factor.

## Order of families

1. damageOverTime (done, #3169).
2. modifiers: needs `loseStacks` to compile to decay, turn-end rules included, and a modifier channel.
3. classBuffs: needs `compiles` on its hook methods and conditions; the modifiers session owns it.
4. defense last: Ward is save-sensitive (stack pools, saved Ward), so it gets an Opus high review.
