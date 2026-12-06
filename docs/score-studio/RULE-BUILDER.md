# Rule builder: program the game from menus and drag and drop

Owner, 2026-12-05: "it should be flexible that I can practically program the game using the menus
and drag and drop and be able to dynamically adjust the effects and results, or have multiple
potential triggers or have fluent triggers where multiple complex conditions can be met".

This extends the trigger DSL in `src/engine/triggers.js` (SPEC §3.6). It does not replace it.
Records and kinds are in [CHARACTER-MODEL.md](CHARACTER-MODEL.md); tasks are RB0 to RB8 in
[COVERAGE-PLAN.md](COVERAGE-PLAN.md).

## 1. What the engine supports today

| Part | Today | Where |
| --- | --- | --- |
| Rule form | `{ on, if?, do, once?, limitPerTurn? }` | `src/engine/triggers.js` `maybeFire` |
| Sources | Stance hooks, mounted properties (relics, gear and tag rules), status hooks, enemy phases; card triggers in hand or another configured zone (in flight, `src/engine/cardTriggers.js` on `feature/StudioWalkthroughBlockers`) | `scanTriggers`, `fireOwnerHooks` |
| Events | `TRIGGER_EVENTS`: the bus events plus `ownerTurnStart`, `ownerTurnEnd`, `hpBelowPct` | `src/model/schemas.js` |
| Conditions | A closed set of about 30 predicates (`hasStatus`, `hpBelowPct`, `cardTagIs`, `inStance`, `atRange`, `turnMetric`, `random`, ...) and `all`, `any`, `not`, which already nest | `evalPredicate` |
| Amounts | Formula objects: `add`, `mul`, `percentMaxHp`, `missingHp`, `missingMana`, `stacks`, `metric`, `energySpent`, `blockOf`, `hpOf`, `cardsPlayedThisTurn`, `traitBonus` | `src/model/formulas.js` (SPEC §3.5) |
| Per-effect gate and repeat | An effect's own `if`; `repeat` on some opcodes | `src/engine/actions.js` |
| Limits | `MAX_EMIT_DEPTH` 64, `once`, `limitPerTurn`; gate keys `kind:owner:id:index` | `triggers.js` |
| Tag rules | Property tags mount rules on a carrier, filtered by `requires` and `excludes`; `cardTagIs` filters by tag | `src/engine/properties.js` |
| Studio | A Triggers section in the card Inspector, words from `triggerWords.js`, a `triggerScale` score weight (in flight) | `tools/score-studio/studio/workspace/inspector/triggersSection.js` |

## 2. The rule, as data

Any record can carry `rules`: a list. Every kind with a `rules` field gets the builder (card, tag or
feature, status, relic, equipment, character, class, loadout, module).

```json
{
  "id": "emberFlare",
  "on": ["cardPlayed", "statusApplied"],
  "if": { "all": [
    { "tagOn": { "of": "card", "tag": "element:fire" } },
    { "compare": [{ "f": "count", "zone": "hand", "of": "owner", "tag": "element:fire" }, "ge", 2] }
  ] },
  "do": [
    { "op": "damage", "target": "enemy",
      "amount": { "f": "mul", "args": [2, { "f": "count", "zone": "hand", "of": "owner", "tag": "element:fire" }] } },
    { "op": "branch", "if": { "hpBelowPct": { "of": "self", "pct": 50 } },
      "then": [{ "op": "heal", "target": "self", "amount": 3 }],
      "else": [{ "op": "block", "target": "self", "amount": 3 }] },
    { "op": "emit", "event": "custom:flare" }
  ],
  "priority": 10,
  "limitPerTurn": 1,
  "cooldown": 2,
  "enabled": true
}
```

## 3. What is new

| # | Addition | Data only, or an engine handler |
| --- | --- | --- |
| 1 | `on` takes a list of events | Handler change, once |
| 2 | `rules` on every kind: characters, classes and loadouts mount as carriers at combat start, like gear does today; modules carry game-wide rules | Handler change, once (new carriers) |
| 3 | `id` on each rule; gate keys use it, so reordering rules keeps their state | Handler change, once |
| 4 | `priority`: higher fires first; ties keep today's order (source kind, then sorted keys) | Handler change, once |
| 5 | Gates `cooldown` (turns), `limitPerCombat`, `enabled` | Handler change, once |
| 6 | `compare: [value, op, value]` with ops `lt`, `le`, `eq`, `ne`, `ge`, `gt` | Handler, once; ops are a registry |
| 7 | Value sources: `count` (zone, owner, tag, type, cost filter), `stat` (an attribute or derived stat), `resource` (HP, SP, MP, Block), `hpPct`, `statusStacks`, `turn`, `eventValue` (a payload field) | One handler per source |
| 8 | Predicates `tagOn` (source, target or card), `inZone` | One handler each |
| 9 | Formula ops `sub`, `div` (floored), `min`, `max`, `clamp`, plus every value source in 7, usable anywhere a number goes | One handler per op |
| 10 | Action `branch` (if, then, else) | Handler, once |
| 11 | Action `loop` (times as an expression, capped) | Handler, once |
| 12 | Action `emit`: a custom event other rules can hear (chains and follow-ups) | Handler, once; custom events are data |
| 13 | Macros: a named condition, value or action list built from existing blocks with parameters | Data only |

After these handlers exist, a new event (custom, via `emit`), a new condition (a macro), a new
amount (a formula over value sources) or a new action (a macro over opcodes) is a Studio edit.
Only a new primitive needs an engine handler: a new way to read state, or a new opcode that changes
state.

## 3.1 Condition forms (RB3)

A condition is an object with `p` naming its entry in `conditions.json`; a value source is `{ "f": id }`.

| Form | Meaning |
| --- | --- |
| `{ "p": "compare", "args": [value, op, value] }` | `op` is an id in `operators.json` (`lt le eq ne ge gt`); a side is a number or a value source |
| `{ "p": "tagOn", "of": "source" or "target" or "card", "tag": id }` | the same matcher as `entityTagIs` and `cardTagIs` |
| `{ "p": "inZone", "card": "self" or "event", "zone": pile, "of": "owner" or "opponent" or "any" }` | the trigger's own card, or the event's card, sits in a zone |
| `{ "p": "macro", "id": id }` | a named tree from the `macros` list of `conditions.json`; expanded at load, a cycle or a missing macro fails the load |

Value sources (`values.json`, scope `condition`): `count` (`zone`, `of`, optional `tag`, `type`, `cost: { op, value }`), `stat` (`of`, `key`), `resource` (`of`, `key` hp, sp, mp or block), `hpPct` (`of`, floored 0 to 100), `statusStacks` (`of`, `status`), `turn`, `eventValue` (`field`, numbers only).
`of` is `self`, `target` or `source` for entities, and `owner`, `opponent` or `any` for card zones.
A `count` cost filter reads the card's charged Stamina price; a card with a variable (X) cost has no number there, so it is counted without a cost filter and matches no cost filter, whatever the operator.
A source that cannot be resolved (no such zone, entity, key or field) makes the compare false and never throws; the validator warns on a count over an opponent.

## 4. Vocabularies are registries

Files in the game package, `games/<game>/rules/vocab/`. Studio's pickers and the validator read
them; the engine checks every rule against them at load.

| File | Each entry |
| --- | --- |
| `events.json` | id, payload fields, words, average fires per turn (for scoring), `custom: true` for emitted events |
| `conditions.json` | id, parameter schema, words, expected chance (for scoring), handler id or `macro` body |
| `values.json` | id, parameter schema, words, typical value (for scoring), handler id or `macro` body |
| `operators.json` | id, symbol, words |
| `actions.json` | opcode, parameter schema, words, score weight, handler id or `macro` body |

Each `handler id` must exist in the engine's handler table; the build fails on an unknown id.
The engine's table is the only code list, and the separation guard (Q3) keeps game words out of it.

## 5. Safety

- **Determinism.** Randomness only through `random` and opcodes that draw from named rng streams.
  Rules fire in a stable order: priority, then today's order. No wall clock.
- **Limits.** `MAX_EMIT_DEPTH` moves to config (64). New caps, all config: fires per event,
  `emit` chain depth, `loop` times. A cut writes a log line the Studio test run shows.
  The validator warns on a static cycle (rule A emits what rule B hears, B emits what A hears).
- **Saves.** Mounts stay unsaved and are re-derived on restore. Gate state is saved under rule-id
  keys; a save with index keys is read by mapping index to id at load.
- **Scoring (CP).** A rule's value is the sum of its actions' values times its expected fires per
  combat: event rate times condition chance, from the vocabulary weights. A `compare` uses the
  value source's typical value; a `branch` weights each side by its condition chance. All weights
  live in `games/<game>/rules/ruleScoring.json`. This extends the in-flight `triggerScale`.
- **Card text.** Every vocabulary entry has words. A rule reads as "When {events}, if {conditions},
  {actions}." Nested trees read as "both", "either" and "not". This extends `triggerWords.js`.

## 6. Studio: a Blueprint-style builder

One component, the `rules` section renderer, used by every kind (KR5 named renderer).

- A rule is a block with three slots: When (events), If (a condition tree), Do (an action list).
- Drag condition and action blocks from a palette that lists the vocabularies. Drop to nest.
- Right-click a block: wrap in AND, OR or NOT; unwrap; duplicate; disable; delete; extract as macro;
  find rules that use it.
- Amount fields accept a number, or open an expression block (drag value sources and ops in).
- Live text preview of the rule in plain words, and the card text it will print.
- Inline validation: unknown ids, wrong parameter types, unreachable branches, cycles.
- The CP change shows beside the rule as it is edited.
- "Test this rule": runs a seeded scenario in the Playtest sandbox with only this record changed,
  and shows each fire, its conditions and the actions in the log.

### 6.1 Reference tools: copy these patterns

| Part | Reference | What we borrow |
| --- | --- | --- |
| Builder canvas | Unreal Blueprints | Blocks from a searchable palette, typed slots, wrong types refuse to connect |
| Events and chains | Godot signals | A record emits a named event; any rule can connect to it; custom events are declared data |
| Condition trees | Unreal Behavior Tree decorators; Unity Visual Scripting | Nested AND, OR and NOT blocks; wrap and unwrap from the right-click menu |
| Expressions | Unreal Blueprint math nodes | A number slot accepts a literal or an expression block built from value sources |
| Macros | Unreal Blueprint macros and functions | Select blocks, "collapse to macro", reuse with parameters |
| Test run | Unreal Play In Editor with Blueprint debugging | Run in the sandbox, highlight each fire, show condition results in the log |
| Rule text | Slay the Spire and Hearthstone card text | One plain sentence per rule, generated, never hand-written |

## 7. Phases

| Phase | Task | Covers | ER |
| --- | --- | --- | --- |
| Now | RB0 | Card triggers in configured zones and the card Triggers section (in flight); tag rules with tag filters (property mounts, `cardTagIs`, in `dev`) | Done or in review |
| 1 | RB1 | Vocabularies to registries, with words and score weights; the engine validates against them | Yes |
| 2 | RB2 | Rules on every kind, `on` lists, rule ids, priority, `cooldown`, `limitPerCombat`, `enabled` | Yes |
| 3 | RB3 | Condition trees: `compare`, value sources, `tagOn`, `inZone`, condition macros | Yes |
| 4 | RB4 | Expressions: the new formula ops, value sources in every amount | Yes |
| 5 | RB5 | `branch`, `loop`, `emit` and custom events, action macros, the new caps | Yes |
| 6 | RB6 | Scoring and card text for every new block | No |
| 7 | RB7 | The visual builder in the Inspector, for every kind | No |
| 8 | RB8 | Test this rule in the Playtest sandbox | No |

## Later

- Trigger-owned player choices (a card or tag trigger that discards or moves a chosen card, or enters a chosen stance) wait for the builder. Until then the validator refuses them (the `refusedInTriggers` flag on entries in `games/ashenspire/rules/vocab/actions.json`) and the trigger effect picker hides the card-zone moves.
