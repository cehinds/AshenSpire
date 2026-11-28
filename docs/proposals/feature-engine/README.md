# Feature engine prototype

A working sketch of the design in [MECHANICS-LAYOUT.md](../MECHANICS-LAYOUT.md).
Run it: `node docs/proposals/feature-engine/demo.mjs`.

## The parts

| File | What it is | Edited by |
|---|---|---|
| `features.json` | Parent registry: on/off switches, events, pipeline order | You, Studio |
| `featureTemplates.json` | Templates: `featureBase`, `statusBase`, `meterBase` | You, Studio |
| `methods.json` | Catalog of general methods and their params (drives dropdowns) | Rarely |
| `features/*.json` | One entry per feature: values, rules, text, requires | You, Studio |
| `generalMethods.js` | The general methods: absorb, drain, decay, setField, loseHealth, applyStatusIf | Code, rarely |
| `featureModel.js` | Builds each feature's state from its JSON `model` | Code, never per feature |
| `feature.js` | One class runs every feature: rules, on/off, tooltip tokens | Code, never per feature |
| `featureRegistry.js` | Loads JSON, merges `extends`, checks references, works out on/off | Code, never per feature |
| `entity.js` | A fighter: one model per feature; events; damage pipeline | Code, never per feature |
| `studioHooks.js` | What Studio calls: feature form, New, Remove check | Code, never per feature |
| `generateFeatureFolders.mjs` | Writes `generated/<id>/`, deletes removed ones, `--check` for drift | Code |
| `generated/<id>/` | Output: schema and guide per feature | Never by hand |

Adding a feature is one JSON file. No JS file is written for it.

## How a hit flows

```mermaid
flowchart TD
    A[features.json<br/>switches, events, pipeline] --> R[FeatureRegistry]
    T[featureTemplates.json<br/>statusBase, meterBase] --> R
    F[features/*.json<br/>ward, block, poise...] --> R
    M[methods.json<br/>method catalog] --> R
    R -->|merge extends<br/>check references<br/>work out on/off| FE[Feature objects]
    FE --> E[Entity<br/>one model per feature]
    H[Hit for 18] --> E
    E --> P{damageTaken pipeline<br/>order from features.json}
    P --> B[block: absorb 3]
    B --> W[ward: absorb 2 x 5]
    W --> PO[poise: drain 0.5 per damage<br/>at 0 apply staggered]
    PO --> HP[health: lose the rest]
    B & W & PO & HP -.->|each step| GM[generalMethods.js]
    FE -. off .-> X[Handle does nothing<br/>whenOff from JSON]
```

## How Studio uses it

```mermaid
flowchart LR
    S[Score Studio] -->|FeatureForm| R[FeatureRegistry]
    R -->|events, methods, model fields,<br/>feature ids, value tokens| D[Dropdowns]
    S -->|New: id + template| J[features/new.json]
    S -->|Remove| C{RemoveFeatureCheck}
    C -->|used by others| N[Refused, names them]
    C -->|unused| DEL[Delete JSON]
    J & DEL --> G[generateFeatureFolders.mjs]
    G --> O[generated/ id folders<br/>created or deleted]
```

- **Form:** each rule shows an event dropdown, a method dropdown, and a field per param.
  - `modelField` params list the feature's model fields.
  - `featureId` params list every feature.
  - `number` params take a number or a `{values.x}` token.
- **Tooltip preview:** filled live from the feature's values.
- **New:** writes `{ "id": "...", "extends": "statusBase" }`; the form fills in from the template.
- **Remove:** refused while another feature requires it (Poise is required by Staggered).

## Demo output

```text
All features on
  after an 18 damage hit: { health: 35, block: 0, ward: 0, poise: 2.5, staggered: 0 }
Ward switched off in features.json
  after an 18 damage hit: { health: 25, block: 0, ward: 2, poise: 0, staggered: 1 }
Poise switched off (Staggered requires it, so it is off too)
  after an 18 damage hit: { health: 35, block: 0, ward: 0, poise: 5, staggered: 0 }
Remove poise? { allowed: false, users: [ 'staggered' ] }
```

## Your examples, as JSON edits

- **Ward 1 per stack:** `ward.json` → `values.perStack: 1`. The tooltip updates itself.
- **Ward never decays:** delete the `turnEnd` rule, or set `values.decayPerTurn: 0`.
- **Ward off:** `features.json` → `"ward": false`.

## Not in the prototype yet

- Save migrations per schema version.
- The real game's 49 ops and 279 mechanics; this sketch has 6 methods and 5 features.

## Studio panels (sample code)

Run: `node docs/proposals/feature-engine/studioDemo.mjs`.

| File | Panel | Reads |
|---|---|---|
| `tryIt.js` | Try it: plays a ready-made fight and lists what changed | `tryItScenarios.json` |
| `ruleText.js` | Rules in plain words | `methods.json` `sentence`, `features.json` `eventWords`, model `label` |
| `fieldProblems.js` | Mistakes shown on the field (path + message) | `studioText.json` |
| `whereUsed.js` | Cards, enemies and features that use it | `features.json` `usageSources` |
| `textFill.js` | Shared `{token}` filling for all of the above | |

```text
1. Try it: Hit for 18 with 3 Block and 2 Ward
  Hit for 18: block.stacks 3 -> 0, health.current 40 -> 35, poise.current 5 -> 2.5, ward.stacks 2 -> 0
2. Rules in plain words
  When you take damage: absorb 5 damage per stack.
  At turn end: lose 1 stack.
4. Where used
  Card Guarding Sigil (as status), Enemy Ash Knight (as ward)
3b. After a typo, a deleted value, and requiring Poise while it is off
  requires[0]: Needs poise, which is switched off, so this feature is off too.
  rules[0].do[0].perUnit: {values.perStak} is not one of this feature's values.
  rules[1].do[0].amount: decay needs a value for amount.
```
