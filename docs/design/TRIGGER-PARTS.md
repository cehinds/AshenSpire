# Trigger parts: one registry, one editor, one evaluator

A trigger is `{ on, if, do: [effects] }`. Every subject that has effects (cards, weapons and
armour, relics and curses, class cards, stances, statuses, characters) uses this one shape.

## Where the parts live

| Part | Registry (JSON, one entry each) | Engine function, registered by id |
| --- | --- | --- |
| Event (`on`) | `games/ashenspire/rules/vocab/events.json` | the bus emits it by name |
| Condition (`if`) | `games/ashenspire/rules/vocab/conditions.json` | `src/engine/conditionHandlers.js` |
| Effect (`do`) | `games/ashenspire/rules/vocab/actions.json` | `src/engine/actions.js` |
| Argument types, option lists | `games/ashenspire/content/triggerArguments.json` | none: data |
| Validation rules and messages | `games/ashenspire/content/effectGrammarConfig.json` | none: data |

The Studio Triggers editor builds its pickers from these files (`tools/score-studio/studio/
triggerVocabSchema.js`), so a new part needs no editor change.

## Add a part in three steps

1. Add one entry to the registry file (id, `words` for the label, `fields` or `spec.allowed`
   and `required` for its parameters).
2. Give each parameter a type in `triggerArguments.json` (text, number, enum with an option
   source, ref). An existing parameter name is reused as is.
3. Add one small function registered by the same id in the engine table. Run
   `node tools/content-build.mjs`.

`tests/studio-vocab-pickable.test.mjs` fails if a part cannot be filled in from the editor's
schema; `tests/rule-vocab-engine.test.mjs` fails if a registry entry names no engine handler
(or the engine has a handler no entry names).

## Parts added for combat rules

- Event `passive`: the trigger never fires; its `modifier` effects are numbers the carrier
  changes while the condition holds (`src/engine/passiveTriggers.js`).
- Effect `modifier`: `{ op:"modifier", modifies:"calc.outgoingDamage", amount:1 }`, or
  `{ modifies:"attribute", attribute:"might", amount:2 }`, or `modifies:"pool.stamina"`.
- Condition `chain`: `{ p:"chain", family:"maneuver:", value?, atLeast? }` is true when the card
  continues a run of plays this turn that share the group (`atLeast` earlier plays).
- Condition `guardOutcome`: `{ p:"guardOutcome", outcome:"broken" | "held" }` on a damage hit.
- Target and ref `attacker`: whoever dealt the hit the event reports.
- Power: a card tagged `trait:power` exhausts when played and its triggers stay on the player
  (`powerDuration: "fight" | "turn"`).
