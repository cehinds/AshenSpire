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

- Engine probes come later, in `src/engine/probes/*.js` (`EngineProbes`).
- The engine never imports `tests/`.
- Test-side extractors live in `tests/checkers/probes/*.mjs`, one module per kind: `json.*`, `config.*`, `csv.*`, `source.*`, `git.*`, `readme.*`, `rule.*`.
- The kind is the part of the id before the dot.
- `tests/checkers/probes/index.mjs` exports a frozen `Probes` map, and an id registered twice fails.
- A probe is `Probe({ configs, root, args })`.
- One suite run memoises each call per (id, args).

## Oracle rule

In `valuesMatch`, the `expected` probe must be of kind `json`.
Expected values come from the JSON the game reads, never from the code under test.
A field may opt out only with `"oracle": "studio"` and a `reason`.
Breaking the rule is suite rule `suiteExpectedNotJson`, and an opt-out with no reason is `suiteOracleNeedsReason`.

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
- `tests/checker-parity.test.mjs` asserts, for each shadow:
  - the legacy suite and its shadow give the same ordered `[name, ok, skipped]` list and count;
  - every `checker-cases.json` case of the legacy checker gives the same `failing` set through both.
- A case whose criteria differ for the template carries `shadowCriteria`.
- Steps:
  1. Scaffold: this doc, the 5 templates with unit tests, the probe registry, runner and rule support, `shadowSuites`, the parity test, and the first port (`generatedFilesCurrent` as a `commandSucceeds` shadow).
  2. Later steps port the other checkers, a few per pull request, each proved by the parity test.
  3. The final step flips the shadows live and removes the legacy checkers.
