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

## Compose: effects that hold effects

A trigger's `do` list (and a card's `effects`) runs in order. These effects nest, to the depth
`combatRules.compose.maxDepth`, so the owner builds a new effect by stacking blocks:

- `{ op:"ifElse", when:<condition>, then:[...], else:[...] }`
- `{ op:"forEach", over:"handCards", where?:<condition>, limit?:N, do:[...] }` (the sources
  are listed in `combatRules.compose.sources`)
- `{ op:"repeat", times:N, do:[...] }` and `{ op:"chance", pct:N, do:[...], else?:[...] }`
- `{ op:"chooseOne", options:[{ id, name, do:[...] }] }` (cards only; a trigger cannot ask)

An amount may be a formula over a named value, for example `{ f:"chainLength", family:"maneuver:" }`
or `{ f:"cardsInHand", per:1 }`.

How to add a compose effect:

1. Add the entry to `rules/vocab/actions.json` (category `compose`), with its fields.
2. Register one function of the same id in `src/engine/effectCompose.js`.
3. Run `node tools/content-build.mjs`.

How to add a named value for amounts: one entry in `rules/vocab/values.json`, one handler in
`src/model/formulaHandlers.js`, and the context field it reads in `formulaCtxFor`.

## Stack: modifiers combine by mode and priority

A modifier is `{ op:"modifier", modifies, attribute?, amount, combine?, priority? }`.
`combine` is one of `replace`, `add`, `multiply`, `max`, `min` (default `add`); lower `priority`
resolves first, then the mode order in `entityModifiers.json` (`stacking.modes`). Every number
a modifier touches is resolved in one place, `ResolveModifierStack` (`src/model/modifierStack.js`),
which also returns the breakdown: the base, then each step with its mode, amount and source.
`ResolveEntityModifiers` gives that breakdown for a carrier.

How to add a combine mode:

1. Add its id to `stacking.modes` (and its label to `stacking.labels`) in `entityModifiers.json`.
2. Add its rule to `MODE_RULES` in `src/model/modifierStack.js`.
3. Run `node tools/content-build.mjs`.

## Recipes: a built trigger or effect list with a name

`games/ashenspire/content/recipes.json` holds `{ id, name, kind:"trigger", triggers:[...] }` or
`{ id, name, kind:"effects", do:[...] }`. A card, relic, status, stance, class or sigil attaches
one by name: a trigger row `{ recipe:"recipe.grit" }` (keys beside it override the recipe's), or
an effect `{ op:"recipe", id:"recipe.weaken" }`. Editing the recipe changes every user of it. The
one resolver is `src/model/recipes.js`; the places it expands are listed in `recipeRules.json`.
It runs when the registries are built and in the validator, so a missing or looping recipe is
refused by name.

How to add a recipe:

1. Build the trigger or effect list once in the Triggers editor and choose Save as recipe.
2. Name it. Attach it from any other carrier with Add recipe.
3. To change one carrier only, use Detach copy there; the recipe stays as it was.

How to let a new carrier use recipes: add one row to `carriers` in `recipeRules.json` (the
collection and the field that holds its triggers or effects).
