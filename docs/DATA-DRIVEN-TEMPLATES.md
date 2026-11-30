# Data-driven tests: 5 checker templates

Status: approved plan. Step 1 (scaffold and first port) is built.

The engine is methods, templates and hooks that Score Studio drives, and the tests work the same way.
A few generic checker templates run every test, and each test is a Studio-edited JSON entry.
Today's 13 checkers (`tests/checkers/*.mjs`, run from `tests/registry.json` `suites`, with cases in `tests/fixtures/checker-cases.json`) collapse into 5 templates.
[DATA-DRIVEN-TESTS.md](DATA-DRIVEN-TESTS.md) lists the checkers being replaced.

## Templates

Each lives in `tests/checkers/templates/<name>.mjs` and exports `Run({ configs, criteria, root, probes })`, returning `[{ name, ok, detail }]`.
Their words, comparisons and limit fields live in `tests/checkers/templates/templates.json`.

| Template | Criteria | Passes when |
| --- | --- | --- |
| `valuesMatch` | `items`, optional `variants`, `fields` (`actual`, `expected`, `compare`, `tolerance`), `name` | `actual` (a game probe) equals `expected` (a json probe): `deepEqual`, or `within` a tolerance |
| `everyHas` | `from`, `in`, optional `bothWays`, `names` | every `from` key is in `in` (and back, with `bothWays`); an item carrying `problem` fails |
| `itemsObeyRule` | `items`, `rule`, `name` | the rule probe returns no problems for the item |
| `runEndsWithin` | `items`, `seeds`, `run`, `limits` (`turns`, `actions`), `name` | each item and seed's run ends inside the limits |
| `commandSucceeds` | `commands` (`[{ name, argv }]`), `detailLines` | `node <argv>` exits 0 |

- A list (`items`, `variants`, `seeds`, `from`, `in`) is literal JSON or a probe call.
- A probe call is `{ "probe": "<id>", "args": { … } }`.
- Text in `args` and `name` patterns may hold `{item}`, `{variant}`, `{field}`, `{seed}` or `{key}`, filled per result.
- Item names must reproduce today's names exactly, so `criteria.off` and history keep working.

## Probes

Probes are named hooks that fetch one value.

- Engine probes (kind `game`) come later, in `src/engine/probes/*.js` (`EngineProbes`).
- The `actual` side of every fight, status, map, reward, deck and card check becomes an engine probe.
- The engine never imports `tests/`.
- Test-side extractors live in `tests/checkers/probes/*.mjs`, one module per kind: `json.*`, `derive.*`, `config.*`, `csv.*`, `source.*`, `git.*`, `readme.*`, `rule.*`.
- The kind is the part of the id before the dot.
- `tests/checkers/probes/index.mjs` exports a frozen `Probes` map, and an id registered twice fails.
- A probe is `Probe({ configs, root, args })`.
- One suite run memoises each call per (id, args).

## Oracle rule

In `valuesMatch`, the `expected` probe must be of kind `json` or `derive`.
Expected values come from the JSON the game reads, or from a pure function of that JSON, never from the code under test.
A `json` probe reads a value as written.
A `derive` probe works a value out of JSON alone, such as a level table lookup or a row merged with its override.
Each derive probe is built with `DeriveProbe({ reads, Derive })` in `tests/checkers/probes/derive.mjs` and registered in its `DeriveProbes` map.
`reads` lists the repo JSON files it reads, and `Derive({ files, args })` gets only those files' data and its args.
A derive probe never sees the suite's configs, the repo root or the engine.
`tests/checker-templates.test.mjs` fails if `derive.mjs` imports from `src/`, `engine/` or `games/` (`deriveForbiddenImports` in `templates.json`).
A field may opt out only with `"oracle": "studio"` and a `reason`.
Breaking the rule is suite rule `suiteExpectedNotJson`, and an opt-out with no reason is `suiteOracleNeedsReason`.

## Checker mapping

Each legacy checker, the template it becomes, and its probes.
`game.*` probes are engine probes; every other kind is test-side.
The probe names are the planned ids; each port registers the ones it uses.

| Legacy checker | Template | Actual or list probes | Expected or rule probes |
| --- | --- | --- | --- |
| `cardLimitsRespected` | `itemsObeyRule` | items: `json.keys` over the card files `CARD_LIMITS` names | rule: `rule.cardLimits` (effects and drawbacks against `CARD_LIMITS`) |
| `cardsMatchJson` | `valuesMatch`, variants base and upgraded | `game.resolvedCard` | `json.value` on the card's fields |
| `contentFilesValid` | `itemsObeyRule` | items: `config.files` | rule: `rule.jsonParses`, then `rule.numbersHaveNotes` as a part |
| `enemiesMatchJson` | `valuesMatch`, variants the levels | `game.fightEnemy` | `derive.enemyLevelHp` (today's enemyJsonNumbers); attributes and cards need `derive.enemyProfile`, which must not call the profile functions |
| `statusesMatchJson` | `valuesMatch` | `game.statusBurst` | `derive.statusRow` (the statuses.json row with its fixCoreMechanics.json override) |
| `settingsDefaultsMatchJson` | `valuesMatch` | `game.settingDefault` | `json.value` at each setting's config path |
| `startingDecksMatchJson` | `valuesMatch` | `game.startingDeck` | `derive.starterRecipe` (starterDeck.json and the gear rows) |
| `rewardsRespectPools` | `itemsObeyRule` | items: classes × seeds; `game.rewardOffers`, `game.shopOffers` | rule: `rule.offersInPool` against `derive.rewardPool` |
| `mapsRespectRoutes` | `itemsObeyRule` | items: tiers × seeds; `game.actMap` | rule: `rule.mapKeepsRoutes` against routes.json, with the criteria tolerance |
| `textKeysResolve` | `everyHas` | from: `source.textKeys` | in: `csv.keys` of uiStrings.csv |
| `toolsIndexed` | `everyHas`, `bothWays` | from: `git.trackedTools` | in: `readme.toolsIndex` |
| `fightsFinish` | `runEndsWithin` | items: classes × enemies; run: `game.headlessFight` | limits: `turns` from criteria |
| `generatedFilesCurrent` | `commandSucceeds` | none | none (built in step 1 as a shadow) |
| `studioCostsMatchFight` (planned; not on dev yet) | `valuesMatch` | `game.fightCardCost` | `json.value` on Studio's cost JSON |

The helper modules `enemyFight`, `enemyJsonNumbers`, `enemySheetRow`, `gameRegistries` and `headlessFight` become the probes above and are then removed.

## Runner

- A suite has exactly one of `template` or `check` (`suiteNeedsTemplateOrCheck`).
- Optional `parts: [{ template, criteria }]` run after the suite's own template or checker, joined in order under the one suite id.
- The suite's `criteria.off` applies to every part.
- `criteria.off` and `on` work as today.
- An unknown template or probe is a suite rule problem (`suiteTemplateUnknown`, `suiteProbeUnknown`).
- The runner passes the known ids; Score Studio checks them only when it is given them.

## Migration

- Legacy checkers and their template versions run side by side.
- `tests/registry.json` `shadowSuites` holds `{ shadowOf, template, criteria }` entries, and no lane runs them.
- A shadow takes its lane, `on` and `configs` from the suite it shadows, and that suite's criteria when it gives none.
- `tests/checker-parity.test.mjs` runs in the slow lane (`runner.lanes.slow`) and asserts, for each shadow:
  - the legacy suite and its shadow give the same ordered `[name, ok, skipped]` list and count;
  - every `checker-cases.json` case of the legacy checker gives the same rows, count and `failing` set through both.
- A case whose criteria differ for the template carries `shadowCriteria`.
- Steps:
  1. Scaffold: this doc, the 5 templates with unit tests, the probe registry, runner and rule support, `shadowSuites`, the parity test, and the first port (`generatedFilesCurrent` as a `commandSucceeds` shadow).
  2. Later steps port the other checkers, a few per pull request, each proved by the parity test.
  3. The final step flips the shadows live and removes the legacy checkers.
