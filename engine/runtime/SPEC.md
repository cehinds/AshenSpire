# Mechanics runtime language

The rules a port (Unity/C#) must implement. The reference is `interpreter.mjs`; the data is the
mechanic folders (`mechanic.json`, `model.schema.json`, `interface.json`, `service.json`,
`cases.json`), `ops.json` and `formulas.json`. The contract for the files is
`docs/ai/json-game-modules/MECHANICS-ARCHITECTURE.md`. A port is correct when every `cases.json`
passes and `tests/runtime-interpreter.test.mjs` scenarios hold.

## 1. State

All state is plain JSON. A call takes a state and returns a new one; the input is never changed.
The `runtime.state` switch (`engine/contracts/switches.schema.json`) picks the shape: `createRuntime({ stateVersion })`
takes `v1` (the default) or `v2`. Any other value is an error `Unknown runtime.state value`.

### 1.1 v2: entities with components (target)

The contract is `engine/contracts/runtime-state.schema.json`; `engine/runtime/stateV2.js` builds and checks it.

```json
{
  "version": 2,
  "entities": { "<ref>": { "tags": ["player"], "components": { "<component>": { "<field>": 0 } } } },
  "globals": { "<global>": {} },
  "scene": { "id": "title", "stack": [] },
  "time": { "tick": 0, "dtMs": 16 },
  "rng": { "seed": 1, "cursor": 0 },
  "mechanics": { "<slug>": {} }
}
```

- The engine names no component or global. A module declares them in its `module.json`: `components` (names put on
  entities), `globals` (names put on no entity), and `componentsSchema` (a file whose `properties.<name>` shapes each one,
  with its `default`). The contract is `engine/contracts/module.schema.json`.
- Missing top-level fields take the defaults in `engine/runtime/stateConfig.json`. A missing entity `tags` reads as `[]`
  and `components` as `{}`. A component an entity has is filled field by field from that component's defaults; a component
  it lacks is not added.
- `scene.id` is the current scene; `scene.stack` holds the scenes under it, oldest first.
- `time.tick` counts fixed steps of `time.dtMs` milliseconds (ADR-003).
- `timers` is the timer queue of the `schedule` and `cancel` ops (section 8.1): `[{ id, atTick, payload }]`, sorted by
  `atTick`, then by `id` in code-unit order. It is absent while no timer waits (an emptied queue drops it), so a state with no
  timers hashes as before.
- `rng.seed` is a 32-bit unsigned integer that never changes; `rng.cursor` counts draws taken (section 9).
- `mechanics.<slug>` is the mechanic's own model state, as in v1.
- `allEnemies` is the list of entities, in key order, whose `tags` contain `enemy`.
- The runtime may add `bindingStateVersion`, `bindingState` and `bindingGates` when module bindings are active.

**Checking.** With `v2`, every `command`, `emit` and `query` checks the state it is given, and `command` and `emit` check the
state they return, against the schema. The host passes its switch environment: `createRuntime({ environment })`.
`local`, `dev`, `test`, or no environment (`null` or absent), check; `release` and `main` skip the check. Any other environment is
an error. A skipped check trusts the host: a state the check would refuse (v1 fields such as `piles` or entity `statuses`
in a v2 state) is unsupported, and ops may then write into the caller's objects.
A failed check is an error `Runtime state v2 is invalid: <path>: <reason>`.

**Paths.** `engine/runtime/statePaths.js` reads (`ReadPath`) and writes (`WritePath`) a dotted path such as
`entities.player.components.combat.hp`. A write copies only the objects and arrays on the path; every other branch stays the
same object, and an array on the path stays an array.

**Hash.** `engine/runtime/stateHash.js` `HashState(state)` is the hex digest of the state's canonical JSON (sorted keys, no
whitespace, `$comment` keys dropped), with the encoding and algorithm named by `engine/contracts/game-profile.json`
(`ashen.canonical-json@1`, `sha256`). Replays and the parity suite compare states by this hash. Key order never changes it. Only JSON data hashes: `undefined`,
`NaN`, `Infinity` and the keys `__proto__`, `constructor` and `prototype` are refused.

**v1 fields on v2.** Portable ops (section 8), formulas (section 7) and `hasStatus` are written against the v1 field
names. With `v2` they read and write those names through the host's alias tables: `stateAliases` (entity field to a
path inside the entity) and `rootAliases` (state field to a path in the state, e.g. `piles` to `globals.zones`).
`engine/runtime/adapters/v1Paths.json` holds both for AshenSpire: the `combat-stats` module's `combat` and `statuses`
components and the `zones` module's `zones` global. A field the tables leave out is an error.

- A read of an aliased field missing from the state takes its module default (`componentDefaults`), so a missing pool
  reads 0 and a missing pile reads `[]`; a stored record fills the members it lacks from its default.
- An op writes by copying only the records on the path; the state given to the call is never changed. A record an op
  edits in place (a pile, the statuses) is copied once per op.
- Random draws take the next `rng.cursor` (section 9).

`engine/runtime/adapters/v1State.mjs` converts whole states: `ToV2(stateV1)` and `ToV1(stateV2)` walk the same tables,
and `ToV1(ToV2(state))` equals the v1 state. `ToV1` sets `rng.seed` to the v1 seed after `cursor` draws and drops the
fields v1 has no place for (`version`, `scene`, `time`). `V1RuntimeOptions(componentDefaults)` gives the
`createRuntime` options above; `ModuleComponentDefaults()` (Node) reads the defaults from the modules' `componentsSchema`.
Every `cases.json` case passes on v2 through the adapter (`tests/runtime-v1-adapter.test.mjs`).

### 1.2 v1: fixed fields (legacy, removed after MG-F12)

```json
{
  "entities": { "<ref>": { "hp": 0, "maxHp": 0, "block": 0, "poise": 0, "poiseMax": 0, "sp": 0, "mp": 0,
                           "statuses": { "<id>": 3 }, "tags": ["enemy"] } },
  "piles": { "draw": [], "hand": [], "discard": [], "exhaust": [] },
  "mechanics": { "<slug>": {} },
  "rng": { "seed": 1 }
}
```

- Entity refs are the keys of `entities` (`self`, `target`, `enemy`, `player`, any other).
- Missing `hp maxHp block poise sp mp` read as 0, `statuses` as `{}`, `tags` as `[]`, each pile as `[]`,
  `mechanics` as `{}`, `rng` as `{ "seed": 1 }`. `poiseMax`, `spMax`, `mpMax` stay absent when absent
  (absent means no cap).
- Statuses hold integer stacks. A status at 0 or below is deleted, never stored.
- Piles hold card ids (strings).
- `mechanics.<slug>` is the mechanic's own model state. Only that mechanic writes it (`set`).
- `allEnemies` is the list of entities, in key order, whose `tags` contain `enemy`.
- v1 states are not checked against a schema.

## 2. Names

A mechanic's slug is its `id`. Public names are `slug.name`. A slug may contain dots, so split
`slug.name` at the longest prefix that is a loaded slug.

- Command: `slug.command`. Event: `slug.event`. Query: `slug.query`.
- Runtime events (raised by ops): `runtime.poiseBroken`, `runtime.staggered`. Payload `{ "target": ref }`.
- With `v2`, the value root `$entity` is reserved (section 4): a variable named `entity` cannot be read by path.

## 3. Entry points

- `command(state, "slug.command", params)` runs every handler `on: "command.<command>"` of that mechanic, in file order.
  No such handler: error `Unknown command`.
- `emit(state, "slug.event", payload)` raises the event (see 6).
- `query(state, "slug.query", params)` evaluates `interface.queries.<query>.value` as a value (section 4)
  with `params` as the variables. It does not change state. No query: error `Unknown query`. The result never shares
  objects with the given state.

- `tick(state, steps)` advances the game by `steps` fixed steps (ADR-003). Each step adds 1 to `time.tick`, runs every
  handler `on: "tick"` with the variable `tick` (the new step number), then, while the first timer in the queue is due at or
  before that step, takes it out and runs the handlers `on: "timer.<id>"` with its payload as the variables. One at a
  time, so a timer cancelled or replaced by an earlier one on the same step does not fire. A timer waits at least 1 step, so none fires on the step that scheduled it.
  `tick` sets `time.dtMs` to the runtime's `dtMs` before the first step.

Each of `command`, `emit` and `tick` returns `{ state, events }`. `events` is the ordered list of
`{ name, payload }` raised during the call; a step raises `tick`, and each fired timer `timer.<id>`.

**Time.** The `runtime.time` switch picks how time moves: `createRuntime({ time, dtMs })` takes `turns` (the default) or
`tick`. A `turns` runtime refuses `tick` (`tick needs runtime.time tick; this runtime runs turns`): turn-based games never
call it, and their turn flow is the `turns` module's settings. A `tick` runtime needs `dtMs`, the game's step length in
whole milliseconds of at least 1, from its settings. `tick` needs `v2` (`tick needs runtime.state v2`) and `steps` a whole
number of at least 0. Any other `time` value is an error `Unknown runtime.time value`. The host owns the wall clock: it
counts real time and calls `tick` with the whole steps due; the runtime never reads a clock.

Every entry point first fills the given state's defaults: v1 with `createState` (section 1.2), v2 with `CreateStateV2`
(section 1.1). With `v2` the filled state is checked on the way in and the result on the way out (section 1.1, *Checking*).

## 4. Values

A value is evaluated in a scope: the variable map (handler params, loop variables) plus the current
mechanic's state.

| Form | Meaning |
| --- | --- |
| number, boolean, null | itself |
| `"$name"` | variable `name`; `"$name.a.b"` reads a field path. If the value so far is an entity ref, the next key reads that entity's field. `"$state.a.b"` reads the current mechanic's state. Unresolved: error `Unresolved $name`. |
| `"$entity.ref.c.f"` | v2 only: field `f` of component `c` on entity `ref` (`entities.<ref>.components.c.f`). `ref` is an entity key, else a variable holding one: unknown, error `Unknown entity ref '<ref>'`. If the first key after `ref` is in the host's alias table (`createRuntime({ stateAliases })`, field name to a path inside the entity, section 1.1), the read follows the alias. With v2, `"$name.a.b"` that reaches an entity ref reads the rest the same way. Unresolved: error `Unresolved $entity.ref.c.f`. |
| `"$model.a.b"` | the calling mechanic's model: its own state `state.mechanics[slug]` merged over the defaults of its `model.schema.json` (`properties.<key>.default`, recursing into object `properties`). State wins, key by key, at every depth. Unresolved: error `Unresolved $model.a.b`. |
| other string | itself (entity ref, status id, card id) |
| `{ "f": op, ... }` | formula, section 7, evaluated to an integer |
| condition object | boolean (section 5) |
| array / other object | each element / each member evaluated |

Entity-ref positions (`target`, `forEach`, `of`) accept a literal ref, `"$var"` holding a ref, or
`allEnemies`. An unknown ref: error `Unknown entity ref '<ref>'`.

## 5. Conditions

| Condition | True when |
| --- | --- |
| `{ "all": [c...] }` | every c is true (empty is true) |
| `{ "any": [c...] }` | some c is true (empty is false) |
| `{ "not": c }` | c is false |
| `{ "cmp": [op, a, b] }` | `a op b`, op one of `< <= == != >= >`; a and b are values; `==` and `!=` compare deeply |
| `{ "hasTag": [ref, tag] }` | the entity's `tags` contain tag |
| `{ "hasStatus": [ref, id] }` | the entity has more than 0 stacks of the status |

Precedence: where a value or a condition is expected, an object with an `f` key is a formula; otherwise an
object whose single key is `all`, `any`, `not`, `cmp`, `hasTag` or `hasStatus` is a condition; any other
object is a plain record whose fields are resolved as values. `cmp` with `<`, `<=`, `>=` or `>` requires
both sides to be finite numbers and raises otherwise; `==` and `!=` accept any values.

## 6. Handlers and steps

A handler is `{ on, when?, do }`. `on` is `command.<name>`, `event.<slug>.<event>`, `tick` or `timer.<id>`
(section 3, `tick`).
Its variables are the command params, or the event payload. If `when` is present and false, the
handler is skipped. Otherwise its `do` steps run in order. Handler depth counts nested handler runs
(commands, listeners, `call`). Starting a handler at depth 32 or more is an error:
`Recursion depth exceeds 32`.

Steps (the first key found decides the kind, in this order):

| Step | Meaning |
| --- | --- |
| `{ "op": name, ...params }` | run a catalog op (section 8) |
| `{ "if": cond, "then": [steps], "else": [steps] }` | branch; missing branch is empty |
| `{ "forEach": ref, "as": name, "do": [steps] }` | for each ref in the list (`allEnemies`, a ref, a `$var` holding a ref or an array, or an array of those), run `do` with variable `name` bound to it |
| `{ "emit": "slug.event", "with": {...} }` | raise the event with the evaluated payload |
| `{ "call": "slug.command", "with": {...} }` | run that command with the evaluated params, now |
| `{ "set": "a.b", "value": v }` | write the evaluated value at the path in this mechanic's state, creating objects on the way (v2: by copying only the records on the path) |
| anything else | error `Unknown step` |

**Raising an event** appends `{ name, payload }` to `events`, then, for every loaded mechanic in load
order, for every handler in file order with `on == "event." + name`, runs the handler with the payload
as variables. Events raised by those handlers append after, depth first.

Handlers may listen to runtime events like any other: `{ "on": "event.runtime.poiseBroken" }` runs
when `poiseDamage` takes a target with poise above 0 to 0, with the variable `target` bound to the ref
(`runtime.staggered`, raised by `stagger`, works the same way). The runtime events belong to no mechanic,
so they are never a listed `emit` target of a mechanic and need no `requires`.

Load order is folder-name order (sorted ascending by folder name).

## 7. Formulas

Closed set in `formulas.json`; code reference `src/model/formulas.js`. A port reimplements it there.
Portable mechanics use only `add mul percentMaxHp missingHp missingMana blockOf hpOf energySpent
cardsPlayedThisTurn stacks`; `metric` and `traitBonus` read engine-only state and are refused in portable
mechanics by the build.
Rules that matter to a port:

- The final result of an evaluation is floored once toward negative infinity.
- `min` and `max` on any node clamp that node's raw value before the floor.
- `stacks` with `per` floors the division at once.
- Before evaluation every `$name` string inside the formula is replaced by the variable's value.
- `of` reads entities by name from the state, plus aliases: every variable whose value is an entity
  ref also names that entity. So with variable `target = "enemy"`, `{ "of": "target" }` reads `enemy`.
  Inside an op's per-target evaluation the variable `target` is rebound to the current target.
- Entity view for formulas: `hp maxHp block`, `mana = mp`, `maxMana = mpMax` (or `mp` when absent),
  `statuses[id].stacks`. Context numbers `energySpent` and `cardsPlayedThisTurn` come from variables of
  those names when numeric, else 0.

## 8. Ops

`ops.json` lists every op and its params. `reference: "portable"` ops are implemented below; any
other op raises `legacy op <name> is not portable`. An op in neither `ops.json` nor `coreOps.json`
(8.1) raises `Unknown op '<name>'`.
A runtime must refuse to start if a portable op has no implementation.
A step that omits a param `ops.json` marks `required` raises `op <name> needs '<param>'`. Params a portable
op does not list in this section (e.g. `oncePerCombat`, `damageSchool`) are accepted and ignored by the
portable runtime; the legacy engine reads them.

Common rules:

- `target` selects entities (section 4). If absent: the variable `target` when defined, else `self`.
  The op applies to each target in order.
- Numeric params are values. Amounts are floored and not below 0 (`max(0, floor(v))`) except
  `stacks` and `restoreStamina`, which are floored and may be negative.
- Pools never go below 0.

| Op | Effect on each target |
| --- | --- |
| `damage` amount, hits (default 1) | repeat `hits` times: take `amount` from `block` first, the rest from `hp` (min 0). `amount` is re-evaluated each hit. |
| `block` amount | `block += amount` |
| `loseHp` amount, nonlethal | `hp = max(0, hp - amount)`, ignoring block. With `nonlethal`, error if `amount >= hp`. |
| `heal` amount | `hp = min(maxHp, hp + amount)` |
| `applyStatus` status, stacks (default 1) | `statuses[status] += stacks`; delete at 0 or below |
| `removeStatus` status, amount | no `amount`: delete the status. Else subtract `amount`; delete at 0 or below. |
| `gainEnergy` amount (default 1), funded | `sp += max(0, amount - funded)`, capped at `spMax` if present |
| `restoreStamina` amount (default 1) | `sp = max(0, sp + amount)`, capped at `spMax` if present. A negative amount takes stamina away (the only portable way to lose sp). |
| `restoreMana` amount (default 1), funded, toFloorPct | by amount: `mp += max(0, amount - funded)`, capped at `mpMax` if present. With `toFloorPct`: `cap = mpMax or mp`; `floor = min(cap, floor(cap * pct / 100))`; `mp = cap` if `mp >= floor` else `floor`. |
| `poiseDamage` amount | `poise = max(0, poise - amount)`. If it was above 0 and is now 0, raise `runtime.poiseBroken { target }`. |
| `gainPoise` amount | `poise += amount`, no cap |
| `restorePoise` amount | `poise += amount`, capped at `poiseMax` if present |
| `stagger` | raise `runtime.staggered { target }` |

Pile ops (no `target`):

| Op | Effect |
| --- | --- |
| `draw` amount (default 1) | move up to `amount` cards from the front of `draw` to the end of `hand` |
| `discard` amount (default 1), random | move up to `amount` cards from `hand` to the end of `discard`: the first card, or with `random` the card at index `floor(r * hand.length)` |
| `exhaust` amount (default 1), random | same, into `exhaust` |
| `addCard` card, count (default 1, min 1), pile (default `discard`), position (`top`, `bottom` or `random`, default `bottom`) | insert `count` copies of the card id at the front (`top`), the end (`bottom`), or, for `random`, each copy at index `floor(r * (length + 1))` with `r` drawn per copy (section 9). Unknown pile: error `Unknown pile`; any other position: error. |

### 8.1 Core ops

`coreOps.json` declares the core op set: generic ops that name no game (`coreOps.js` implements them,
`coreOpRunner.js` checks and resolves their params). Each is `portable: true` and has at least 3 cases in
`cases/<op>.json`, which `coreOpCases.mjs` runs (`tests/runtime-core-ops.test.mjs`).

- An op step whose name `ops.json` does not list runs as a core op; a legacy op of the same name wins.
  Not in either catalog: error `Unknown op '<name>'`. `tests/runtime-core-ops-guard.test.mjs` keeps the
  names apart and free of game words (separation guard lists, module ids, components, globals and ops).
- Core ops run only on `v2`; with `v1` they raise `core op <name> needs runtime.state v2`.
- Unknown params, missing required params and params of the wrong type raise as in section 8. Param
  types: `statePath`, `value` (finite number), `integer`, `string`, `stringList`, `object`, `any`.
  Values are evaluated (section 4) and copied, so a written value never shares objects with state.
- A `statePath` is a dotted string. A key starting with `$` is replaced by that variable's value, which
  must be a string or an integer. It starts at `entities`, `globals` or `mechanics` and names at least
  one more key. Under `entities` the entity must exist.
- A write copies only the objects on the path (section 1.1) and creates missing records. A list on the path
  takes only an existing index written canonically (`1`, not `01`); a number, string, boolean or null on the path
  is an error. No write or delete may use the key `__proto__`, `constructor` or `prototype` (spawn ids included).
- A missing number reads as 0, a missing list as `[]`; a null field is not missing. A number result,
  `random`'s included, must be finite.

| Op | Effect |
| --- | --- |
| `set` path, value | write value at path |
| `add` / `sub` path, amount | number at path plus / minus amount |
| `mul` path, factor | number at path times factor |
| `clamp` path, min, max | number at path held to `[min, max]`; needs a bound; `min > max` is an error |
| `push` path, value | append value to the list |
| `insert` path, value, index | insert before index, `0 <= index <= length` |
| `remove` path, index or value | index: remove that member (`0 <= index < length`); value: the first deeply equal member, none is no change; neither: delete the record field at path (missing: no change) |
| `move` from, to, index or value, count (default 1), at | up to count times: take the member at index (default 0) or the first equal to value from `from`; stop when there is none; insert it in `to` at `at` (default the end). `from` and `to` may be the same list. |
| `spawn` id, tags, components | add entity id (an existing id is an error); its components are filled from the runtime's `componentDefaults` |
| `destroy` id | remove entity id (unknown: error) |
| `emit` event, payload (default `{}`) | raise the event, as the `emit` step |
| `random` path, min, max | write `min + floor(r * (max - min + 1))` at path, `r` the next draw (section 9); `min > max` is an error |
| `setScene` scene | `scene.id = scene` |
| `pushScene` scene | push `scene.id` on `scene.stack`; `scene.id = scene` |
| `popScene` | `scene.id` = top of the stack, removed from it; an empty stack is an error |
| `schedule` id, delay, payload (default `{}`) | queue timer id at `time.tick + delay`; a timer with the same id is replaced; `delay` below 1 is an error |
| `cancel` id | remove timer id from the queue; an unknown id is no change |

The commands `scene.go`, `scene.push` and `scene.pop` (engine/core/scenes) drive these three ops from the `entry` and `scenes` of `game.json`.
A transition is `scene.go { transition }` on the current scene; an unknown one is an error.

Mechanics built by `tools/build-game.mjs` still list only `ops.json` ops; modules declare core-op steps in MG-F2.2.

### 8.2 Module ops

Each op of `ops.json` has an owner module (`opOwners.json`). A module's `module.json` names its ops
file with `"ops": "ops.json"`; that file has the `ops.json` shape (`engine/contracts/module-ops.schema.json`):
per op its params, description, `reference` and `legacy` binding (the file and symbol that run it).

- The game switch `runtime.ops.<module>` picks where that module's ops are read: `legacy` (the default)
  from `ops.json`, `module` from the module's file. `opCatalog.js` builds the catalog; `loadOps` with
  `switches` reads it, without them it returns `ops.json`. Names never change, so saves and content keep working.
- With `module`, only modules the game's profile declares and does not switch off (`false`) load their
  ops; an off module's ops are not in the catalog. A module may add ops `ops.json` does not list.
- An op with no owner, an op a module declares that another module owns, or an owned op missing from a
  module switched to `module` is an error. With every switch at `module` the catalog equals `ops.json`, `steps` aside
  (`tests/runtime-module-ops.test.mjs`); the count of `legacy` ops there only goes down.
- An op may carry `steps`: the op written as handler steps (section 6) and core ops (8.1). On `v2` the
  evaluator runs them in place of the engine code; on `v1` the engine code runs. Each param binds as a
  variable of its name (a missing one from `stepDefaults`); a formula binds unevaluated, so each target
  re-evaluates it as in section 8; `targets` holds the op's target entities (section 8, `target`).
  A `legacy` op with `steps` runs on `v2` too. Steps must give the engine code's state and events:
  `block`, `gainPoise`, `applyStatus`, `draw`, `heal` and `stagger` have steps, each checked against
  its engine code (`tests/runtime-module-ops.test.mjs`). The other portable ops need a cap that may be
  absent, a loop count or a random choice; the legacy ops read fields no v2 component holds yet.

## 9. Determinism

- No clock, no host randomness, no map iteration order that is not specified: iterate entities and
  mechanics in key insertion order (entities) and sorted folder order (mechanics).
- The only random source is `state.rng.seed`, a 32-bit unsigned integer. Draw `r` in [0, 1) with
  mulberry32, which also advances the seed:

```text
seed = (seed + 0x6D2B79F5) mod 2^32
t = seed
t = imul(t xor (t >> 15), t or 1)
t = t xor (t + imul(t xor (t >> 7), t or 61))
r = ((t xor (t >> 14)) as uint32) / 4294967296
```

  (`>>` is unsigned shift, `imul` is 32-bit integer multiply, `+` after `imul` wraps at 32 bits.)
  `discard` and `exhaust` with `random`, and `addCard` with `position: random`, use it.
- v2 keeps `rng.seed` fixed and counts draws in `rng.cursor`; the random pile ops draw this way on v2. Draw `n` (cursor `n - 1` before it) uses
  `seed + n * 0x6D2B79F5 mod 2^32` as the advanced seed above, so v1 and v2 give the same draws from the same seed
  (`engine/runtime/stateV2.js` `DrawRandom`).
- The same state, command and params always give the same result and events.
- The same state and steps always give the same `tick` result, whether the steps come in one call or many:
  timers sit in state, keyed by step, and fire in `atTick` then `id` order. `tests/runtime-tick.test.mjs` runs
  10,000 steps with a fixed input every 1,000 and compares the state hash (section 1.1) with a stored one.

## 10. Cases

`cases.json` is an array of `{ name, given?, when, then }`.

- `given`: a partial state (defaults filled as in section 1).
- `when`: one of `{ command, with }`, `{ event, with }`, `{ query, with }`.
- `then.entities`, `then.piles`, `then.mechanics`: partial match. Objects match key by key; every
  other value, arrays included, must be deeply equal.
- `then.events`: event names that must appear in the result events in this order (other events may sit between).
- `then.value`: for a query, deep equal to the returned value.
- `when: { "event": "slug.event", "with": {...} }` raises the event with that payload (runtime events such as
  `runtime.poiseBroken` included), so a listener is tested without a command that causes it.
- `then.error`: the call must fail with a message containing this text.

A case passes when every part of `then` holds.
