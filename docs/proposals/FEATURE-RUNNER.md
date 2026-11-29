# Feature runner

A feature's rules (`content/source/features/<family>/<id>.json`) decide what it does in a fight.
Score Studio edits those rules; no per-feature JS is needed.

## How it works

- One module: `src/model/features/featureRunner.js`.
- A method in `content/source/features/methods.json` may carry `compiles`:
  - `{"hook": {op...}}`: the step becomes an effect in a status hook. The existing ops
    interpreter (`src/engine/actions.js` OPCODE_HANDLERS, fired by `fireOwnerHooks`) runs it.
  - `{"field": name, "value": ...}`: the step sets one status field the generic engine reads
    (`decay` in `src/engine/statuses.js`, `fluxPerTurn` in `src/engine/triggers.js`).
  - `{statusId}` and the step's own settings (`{amount}`, `{turns}`) fill the template.
- `ProjectFeatureParts` (`featureCatalog.js`) is the one place a feature part reaches the
  game, the build and every tool. For a family on the runner it drops the hand-written `hooks`,
  `decay` and `fluxPerTurn` of the part and writes the compiled ones.
- No second interpreter: compiled hooks run through the same trigger gate, keys and queue as
  before, so saved `triggerState` keys stay the same.

## The switch

`content/source/features/features.json` `runner`:

- `families.<family>`: `true` runs the family on the runner; `false` keeps its `legacyCode`.
- `part`: the part the runner writes (`status`).
- `fieldDefaults`: what a field is when no step sets it (`decay` is `none`).

Moving a family: switch it on, prove parity (`tests/feature-runner.test.mjs`, the family in
`tests/fixtures/feature-runner-cases.json` `parityFamilies`), then delete the hand-written fields
and the `legacyCode` pointer.

## Parity proof

- Rules alone rebuild every status of the family: `statuses.json` projected with the
  hand-written fields removed equals the legacy projection (deep equal).
- Seeded fights (3 seeds x 3 rule variants, 4 turns, every family status on both sides) give the
  same event log and fighters with the runner on and off.
- `damageOverTime` runs on the runner: its parts hold no `hooks`, `decay`, `fluxPerTurn` or
  `legacyCode`. Its generated status rows are deep equal to the hand-written ones, and
  `coresim --class all --runs 6 --records` prints byte-identical JSON before and after.
- `modifiers` and `defense` differ only in `decay`, because their `loseStacks` / `perTurnEnd`
  steps do not compile yet (see below).
- Guard: a family switched on whose part still hand-writes a runner field is a blocking
  catalog mistake (`runnerHandWritten`), shown in Score Studio.

## Method map

`runs` is where the behaviour lives today. Phase is where it happens in a turn.
"Compiles" means the runner already drives it from the rule.

| Method | Features | Real code today | Phase | Runner |
|---|---|---|---|---|
| loseHpPerStack | burn, venom, crimsonBlight, necroticBlight | status hook `loseHp` stacks, actions.js loseHp | owner turn-start hooks | compiles (hook) |
| healPerStack | regen | status hook `heal` stacks, actions.js heal | owner turn-start hooks | compiles (hook) |
| drainWard | burn, crimsonBlight | `fluxPerTurn`, triggers.js fireOwnerHooks, reaction rules 2 only | start of owner hooks | compiles (field) |
| fadeByDecay | burn, venom, fireVulnerable, frail, vulnerable, weak | `decay: perTurnEnd`, statuses.js decayAtTurnStart (fixCore) / decayAtTurnEnd | turn start (fixCore) or turn end | compiles (field) |
| countDownTurns | crimsonBlight | `decay: {duration}`, statuses.js | turn start (fixCore) or turn end | compiles (field) |
| restartTurns | crimsonBlight | applyStatus refreshes duration | status apply | engine default for duration statuses |
| explodeChance | burn | elementIdentity.js ElementTurnStart, reads coreElement part | element turn start | not yet |
| addPercentPerStack | burn, fireVulnerable | elementReceiptStages.js, reads coreElement / elementVulnerability | damage receipt | not yet |
| loseStacks | barrier, staggered, ward, precision; multiHit, prepared, reach (turn end) | featureValues.js TurnStartStackLosses, statuses.js decayAtTurnStart | turn start (fixCore) | partly; turn-end rules are never read |
| loseAllStacks | none | statuses.js removeStatus | - | unused |
| stackPool | ward | stackPool.js, statuses.js applyStatus | status apply | not yet |
| applyStatus | poise, staggered | actions.js fixCoreStagger, statuses.applyStatus | poise break | not yet |
| loseStamina | staggered | actions.js fixCoreStagger (pending SP loss) | poise break | not yet |
| skipTurn | none | actions.js staggerEnemy | enemy turn | unused |
| raiseMaximum | barrier | combatRatings.js barrierPoiseBonus (reads ratingsRules, not the feature) | rating read | not yet |
| takeMoreDamage | none | actions.js getMult damageTakenMult | attack | unused |
| addPerStack | strength, dexterity, precision | statuses.js getAdd; stanceHit.js for precision | attack, block gain, roll | not yet |
| multiplyWhileHeld | frail, vulnerable, weak | statuses.js getMult; fixCore uses its own factors | attack, block gain | not yet |
| raiseByGrant | magicVulnerable | actions.js computeAttackDamage | attack | not yet |
| repeatAttack | multiHit | gearEffects.js GearStatusRules | card resolve | not yet |
| ignoreRetreat | reach | gearEffects.js | card resolve | not yet |
| empowerNextPayoff | prepared | card content (hasStatus + removeStatus) | card effect | not yet |
| block, wardHp, wardPoise, stancePoise, weaponPoiseDrain, standardPoiseAfterWard, standardSplit | block, ward, poise | gameProfileCombat.js PROTECTION_STAGE_HANDLERS | damage pipeline | already generic: the pipeline order is JSON |

## Order of families

1. damageOverTime (done): every rule step that changes play compiles; the hand-written
   `hooks`, `decay` and `fluxPerTurn` are gone from its parts. `explodeChance` and `addPercentPerStack`
   still read the Burn `coreElement` part.
2. modifiers: needs `loseStacks` to compile to decay (including turn-end rules) and a modifier
   channel for `addPerStack` / `multiplyWhileHeld`.
3. defense: Ward is save-sensitive (stack pools, saved Ward). Last, with an Opus high review.

## Known gaps found by the survey

- Wrong `runs` pointers: loseStamina, applyStatus, raiseMaximum, takeMoreDamage, addPerStack
  (precision), ignoreRetreat, empowerNextPayoff.
- `legacyCode` names a symbol that does not exist: prepared, vulnerable.
- Ignored values: turn-end `loseStacks` rules; fixCore's vulnerable and weak factors.
