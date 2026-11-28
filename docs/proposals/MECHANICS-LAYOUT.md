# Mechanics config: today and proposed

Proposal for the owner to approve. No files have moved yet.

## Today: one mechanic, many homes

- **Ward** is spread over 4 files and JS:
  - `statuses.json`: name, icon, stacking, decay, tooltip.
  - `fixCoreMechanics.json` → `ward`: HP per stack, decay, routing.
  - `mechanics/protection.json`: damage order (block, then Ward).
  - `uiStrings.csv`: tooltip wording.
  - JS: `if (id === 'ward')` branches in 4 engine files.
- **`fixCoreMechanics.json`** is a catch-all of 27 unrelated sections:
  - ward, poise, staggered, counter, pierce, accuracy, range, bands, elements, spellCosts,
    stance, statuses, defaultTags and more.
- **Tags** are split over 5 places:
  - `tagFamilies.csv`, `tagging.csv`
  - `actionCosts.json` (COST_TAGS, CAST_TAGS, KEYWORD_TAGS, RANGE_TAGS)
  - `fixCoreMechanics.json` → `defaultTags`
  - `schemas.js` → `mechanicTags`
- **Same topic, different files:**
  - Poise: `fixCoreMechanics.poise`, `balancePoise.json`, `balanceStagger.json`.
  - Elements: `fixCoreMechanics.elements`, `framework/mechanics.json` → `elements`.
  - Card costs: `actionCosts.json`, `mechanics/costGrowth.json`, `mechanics/useLimit.json`.
- **Still in JS:** 14 statuses and their rules table (`combatStatusRules.js`); tooltip sentences
  for weak, vulnerable, staggered, evade, precision, barrier; Block and Poise glossary text.

## Proposed: parent, child, grandchild

- **Rule:** a parent file holds the defaults for its category.
  - A child file holds one sub-category and overrides only what differs.
  - A grandchild holds one entry (one status, one tag family) when it needs its own tuning.
- The content build already reads folders (`cards/`, `mechanics/`), so this is a layout change,
  not a new loader.

```text
content/source/mechanics/
  mechanics.json            parent: version, shared numbers, damage pipeline order
  tags/
    tags.json               every gameplay tag: id, family, label, $note
    families.json           what can be tagged (was tagFamilies.csv)
    costTags.json           cost, cast, range, keyword tags (from actionCosts.json)
    defaults.json           default tags per entity (was fixCore defaultTags)
  statuses/
    statuses.json           shared rules: decay step, caps, lifecycle wording, token list
    defense/                ward.json, barrier.json, block.json, evade.json
    damageOverTime/         bleed.json, burn.json, blight.json, frost.json
    modifiers/              strength.json, weak.json, vulnerable.json, frail.json
    control/                staggered.json, sleep.json, prone.json
    (each grandchild: numbers, decay, triggers, tags, tooltip with {tokens})
  combat/
    damage.json             damage order, pierce, smash vs defensive, guard interaction
    protection.json         block and ward pipelines
    poise.json              poise, stagger, break rules (3 files merged)
    accuracy.json           hit roll, evasion, precision, perception
    range.json              range and bands
    counter.json            counter, reflect, reaction
    stances.json            stance rules and stance benefits
    elements.json           elements and flux (2 files merged)
  cards/
    costs.json              action cost table, cost growth, spell costs
    limits.json             card limits, use limits, exhaust, wither
  resources/
    resources.json          mana, stamina, weight, energy, draw
  feel/
    combatFeel.json         shake, hit stop
```

## What changes for you

- Ward lives in one file: `mechanics/statuses/defense/ward.json`.
  - Per stack, decay (none, turn end, turn start), triggers and tags are all there.
  - Its tooltip reads `Blocks {perStack} damage per stack.`, so changing the number updates the text.
- Studio gets a **Mechanics** section that mirrors this folder tree.
  - Dropdowns are built from the JSON itself: decay kinds, trigger events and tags come from the
    parent files, so a new option added to JSON appears in the dropdown with no code change.
- Every JS `if (id === 'ward')` branch becomes a generic rule the status row turns on.

## Schemas (owner, 2026-11-28)

- `src/model/schemas.js` keeps its name and becomes the parent schema module.
  - Child schema modules sit beside it, one per category (tags, statuses, combat, cards).
- The schemas read their values from JSON: allowed ids, decay kinds, trigger events, tag lists.
  - Code keeps only the shape checks; no list of names stays in JS.

## Generic engine, JSON features (owner, 2026-11-28)

- **JSON is the only source.** A feature entry holds id, name, description, `enabled`, values,
  `requires` / `affects`, and `rules`: a list of general actions with their values.
  - Ward: `on: damageTaken` → `absorb { pool: ward, perStack: {value} }`; `on: turnEnd` → `decay`.
- **A handful of classes, no per-feature code:**
  - **Feature:** registry entry, on/off gate, `whenOff` neutral values from JSON.
  - **Model:** state built at runtime from the feature's schema (EF Core code-first style).
  - **Op:** one general action; `engine/runtime/ops.json` already has 49.
  - **Pipeline:** ordered stages from JSON (damage: Block, Ward, Poise, HP).
  - **Events:** turn start, on hit, on play; features listen by name.
- **Folders are generated.** The build writes `engine/mechanics/<id>/` (schema, guide, cases) from
  the JSON, deletes it when the feature is removed, and fails the check on drift.
- **Studio uses templates:** "New status" copies `extends: statusBase`; "Remove" lists every user first.
- **Migrations:** each schema change bumps a version with a JSON migration step, so old saves
  upgrade instead of being refused.
- **Escape hatch:** a rule no combination can express gets one new general op in code, reusable
  by any feature; never an op for one feature.
- **Tests:** each feature's `cases` run automatically (ties into the test registry).
- **First batch:** Block, Ward, Barrier, Poise (they share the damage pipeline), output proven
  unchanged before any retune.

## How it ships

- PR 1: the new folder tree with files moved as-is; the build reads both, output unchanged.
- PR 2: statuses split into grandchildren with tokens; the JS status branches become generic rules.
- PR 3: the tag files merged under `tags/`.
- PR 4: the Studio Mechanics section with JSON-built dropdowns.
- Each PR proves the game output is byte-for-byte unchanged before anything is retuned.
