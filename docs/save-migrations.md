# Changing a feature's saved model

A feature file (`games/ashenspire/content/features/<family>/<id>.json`) carries `modelVersion` (1 from
`featureBase` in `templates.json`) and `migrations`, the steps old saves take to reach it.

1. Change the model, then raise `modelVersion` by one.
2. Add a step `{ "from": <old>, "to": <new>, "ops": [...] }` to `migrations`.
3. Ops (`features.json` → `migrations.ops` lists each one's settings): `addField {path, default}`,
   `renameField {from, to}`, `removeField {path}`, `mapValue {path, map}`. A step's `scope`
   (`migrations.scopes`) says where its paths start: `fighter` (default) on each saved fighter,
   such as `statuses.{statusId}.stacks`, or `fight` on each saved fight snapshot, such as
   `fixCoreRules.ward.routing`. Paths have the feature's own fields filled.
4. The content build refuses a gap in the steps, a step past `modelVersion`, an unknown op or
   scope, a missing or wrong-kind setting, and a rename to the same path or into another object.
5. When the first feature reaches `modelVersion` 2, raise `RUN_SCHEMA_VERSION` in the same change,
   so a build from before migrations refuses those saves as newer instead of rewriting them.

On load (`src/model/features/featureMigrations.js`), every saved fight runs the steps it is
behind on, each on its scope's fighters or snapshots; the stepped fields are checked against the
model, and the heal ledger notes each upgrade. The steps run inside `migrateRunSchema`, after its
schema bring-forwards and before the run shape check, so a check tightened later never refuses a
save that a step was written to fix. A save from a newer build is refused and kept in
its slot. A run stores `featureModelVersions` only for features above version 1.

## The runtime history

`games/ashenspire/runtime-history.json` lists the runtime hashes old saves may carry
(`previousRuntimes`, `hostRuntimes`) and each feature's `modelVersion` and saved-model hash.
`node tools/game-config.mjs build` appends a moved runtime hash itself; no hand pin is needed.
It refuses a changed saved model whose `modelVersion` was not raised, and `check` fails on a
stale file.

## Old runs use today's rules

A run's saved author is resolved again against this build's catalog, keeping its own overrides.
The run loads on the result (`LoadSavedRunContext`, `loadRun(..., { repinFrom })`).
Its profile is replaced; its deck, HP, gold, map and starting kit stay.
A run holding a saved fight finishes it on its own rules first.
A re-pin that fails, or whose run would not load again after a save, is dropped.
The run then loads on its own pin and nothing is archived (`repinRefused`).

Which rule copies a moved run takes is set in Score Studio, Game content, Saves.
The file is `games/ashenspire/content/balanceSaveUpgrades.json`, read as `balance.saveUpgrades`.

- `repinOldRuns` is the master switch; off, every run keeps the rules it was saved with.
- `ruleGroups.<id>.onLoad` is `today` (rebuild from today's profile) or `keep` (the run's copy).
- Range, reactions, combat matchups, derived stats and equipment profiles ship as `today`.
- Progression and level rewards ship as `keep`, since they check what the run earned.
- Set to `today`, a group whose new rules would change what the run earned keeps the run's own.
- Content validation and the Saves section flag a policy with a missing, unknown or bad entry.
- The group ids map to run fields in `REPIN_RULE_GROUPS` (`src/model/runRuleCopies.js`).
