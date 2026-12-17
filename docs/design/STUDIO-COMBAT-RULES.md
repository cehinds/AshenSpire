# Studio combat rules: survey and design

Goal: the owner authors Grit (a Power that gives Block for back-to-back same-stance cards), the
three stance matchup bonuses and the Blight curse in Score Studio, on the Ash n Sword project,
without hand-editing JSON. This note records what the engine and Studio already have and what
this branch adds. Everything added is data read through the existing pipeline; code implements
generic mechanisms and never names a card id.

## Survey: what exists

| Topic | Exists (where) | Missing |
|---|---|---|
| Keywords such as exhaust | `keywords: ["exhaust"]` on a card; `finishAbilityPlay` moves it to the exhaust pile (`src/engine/combat/combatTurn.js`); ids in `content/effectLifecycleConfig.json` | A way to say "this tag exhausts and installs its triggers" |
| Persistent powers or auras | Statuses with `hooks` (`statuses.json`); `recurringBuffs` (`trait:recurring`); `RegisterDynamicEntrySource` (`src/engine/dynamicEntryHooks.js`) already feeds live `{ on, if, do }` rows to the bus for a stance. `classification.power` is only a tag, and type `power` leaves play | A power source that installs a played card's `triggers` for the fight or the turn |
| Card triggers | `{ on, if, do, once, limitPerTurn }` on cards, relics, stances, statuses (`src/engine/triggers.js`, `cardTriggers.js`); events `cardPlayed`, `damageDealt`, `blockBroken`; conditions `cardTagIs`, `cardTypeIs`, `inStance`, `turnMetric`, `firstCardThisTurn` (`rules/vocab/conditions.json`, `src/engine/conditionHandlers.js`) | A condition on the card played just before this one |
| Stance matchup bonuses | The triangle (`bundle.json` `stances.triangle`): `beats`, `winnerMultiplier`, per-pair `outcomes` (multiplier, flat, stacks) with Studio's Matchups grid (`pairGrid`, `stanceMatchups` adapter); `blockBroken` event; `ApplyMatchupStacks` | Conditional rules: by outcome of the hit (guard broken or held) or by a streak in the stance |
| Statuses Vulnerable, Weak | `vulnerable`, `weak` in `statuses.json` | none |
| Stat targets | `modifiers[]` on any carrier: `pool.stamina` (max SP), `stat.<attribute>` (Might, Agility), applied by `ApplyPoolModifiersToEntity` and `EffectiveEntityAttributes` (`src/model/entityModifiers.js`); relics mount `modifiers` and `triggers` (`src/engine/properties.js`) | Studio's relic form has a `modifiers` field; derived-stat view has to read it too |
| Curses | `classification.curse` is a card tag (curse cards in a deck). No relic-like curse | A curse carried like a relic |
| Weapon arts | `equipment.weaponArts` module setting (Core: true) gates `configuredWeaponArtInstances` (`src/model/loadout/grants.js`); `weaponCardPackages.json` lists each weapon's arts | A Features switch for it |
| Hand highlights | `.hand` cards carry `unaffordable`, `is-stacked` (`src/ui/components/hand.js`); no outline for "would trigger" | A glow class and a rule that feeds it |

## What this branch builds

### Power keyword
`games/ashenspire/content/powerRules.json` names the power tag (`power`), the pile it goes to
(exhaust) and the default duration (`fight`; a card may say `turn`). When a card with the tag
resolves, it exhausts and its `triggers` become a persistent source on the player
(`src/engine/powers.js`, registered through `RegisterDynamicEntrySource`). Studio shows the duration
on power cards.

### Chain condition
`{ p: "chain", family: "maneuver:", value?: "smash" }`: the card just played has the same group
(a tag in the family) as the card played immediately before it this turn, optionally only for one
value. The play log lives on the player's counters and resets at turn start; a card of another
group breaks the chain.

### Grit, authored as data
```json
{
  "id": "grit",
  "type": "skill",
  "tags": ["power"],
  "powerDuration": "turn",
  "triggers": [
    {
      "on": "cardPlayed",
      "if": { "p": "chain", "family": "maneuver:" },
      "highlight": true,
      "do": [ { "op": "block", "target": "owner", "amount": 1 } ]
    }
  ]
}
```

### Hand glow
While a live trigger has `highlight: true` and a `chain` condition, each hand card that would
satisfy it if played next, and is affordable, gets the glow class. The predicate is generic:
`WouldTrigger(ctx, trigger, card)` evaluates the trigger's `if` against a hypothetical play.
Class name and colour are in `content/handGlow.json` and the stylesheet token.

### Stance matchup rules
`stances.triangle.matchupRules` is a list of `{ attackerStance, defenderStance, when, effect }`.

| `when` | Means |
|---|---|
| `guardBroken` | the hit took the defender's Block to 0 and dealt damage |
| `guardHeld` | the defender had Block and the hit did not break it |
| `successiveInStance` | the attacker was already in this stance and played earlier cards of it this turn; `perStep` and `stacks` say the increment |

Effects: `{ type: "status", status, stacks, target: "attacker" | "defender" }` or
`{ type: "damage", amount }`. Studio edits the list in a "Stance matchups" section (gated by the
Stances feature). Nothing is authored into the stock game.

### Curses
A curse is a relic with `curse: true` and `modifiers` (`pool.stamina` -1, `stat.might` +1,
`stat.agility` +1). Chosen over a new kind because relics already mount `modifiers` and appear in
Loadout; the flag only changes the card face and the Studio group.

### Weapon arts feature
A `weaponArts` Features row flips `equipment.weaponArts`. Off: weapons lend no art cards.
