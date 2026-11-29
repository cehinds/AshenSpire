// tests/checkers/suites.mjs — runs the data-driven suites in tests/registry.json `suites`.
// A suite names a checker, the configs it reads and its criteria; adding a test is adding an entry.

import { Checkers } from './index.mjs';
import { LoadConfigs } from './load.mjs';

const SUITES_KEY = 'suites';
const RUNNER_KEY = 'runner';
const NOTE_KEY = '$note';
const FAIL_NAMES_FIELD = 'suiteFailNamesShown';
const NAME_JOINER = ', ';

export const SuiteLanes = Object.freeze({
  core: 'core',
  discovered: 'discovered',
});

function suiteError(id, detail)
{
  return new Error(`suite ${id}: ${detail}`);
}

function validatedSuite(id, suite)
{
  if (!Object.values(SuiteLanes).includes(suite?.lane))
  {
    throw suiteError(id, `lane must be one of ${Object.values(SuiteLanes).join(NAME_JOINER)}`);
  }
  const checker = Checkers[suite.check];
  if (typeof checker !== 'function')
  {
    throw suiteError(id, `unknown checker ${JSON.stringify(suite.check)}`);
  }
  return checker;
}

// A name listed in criteria.off is reported as skipped with its reason, never as a pass.
function applyOffItems(results, criteria)
{
  const off = criteria?.off ?? {};
  return results.map((result) =>
  {
    if (!(result.name in off))
    {
      return result;
    }
    return {
      ...result,
      ok: true,
      skipped: true,
      detail: off[result.name],
    };
  });
}

function checkedResults(id, suite, root)
{
  const checker = validatedSuite(id, suite);
  const configs = LoadConfigs(root, suite.configs);
  const results = checker({
    configs,
    criteria: suite.criteria ?? {},
    root,
  });
  if (!Array.isArray(results))
  {
    throw suiteError(id, `checker ${suite.check} returned no result list`);
  }
  return applyOffItems(results, suite.criteria);
}

export function SuiteList(registry)
{
  const suites = registry?.[SUITES_KEY] ?? {};
  return Object.entries(suites)
    .filter(([id]) => id !== NOTE_KEY)
    .map(([id, suite]) => ({
      id,
      suite,
    }));
}

export function SuitesInLane(registry, lane)
{
  return SuiteList(registry).filter(({ suite }) => suite?.lane === lane);
}

// The outcome of one suite: skipped with a reason, an error naming the suite, or its results.
export function RunSuite(id, suite, root)
{
  const outcome = {
    id,
    skipped: suite?.on === false,
    reason: suite?.reason ?? '',
    results: [],
    error: '',
  };
  if (outcome.skipped)
  {
    return outcome;
  }
  try
  {
    outcome.results = checkedResults(id, suite, root);
  }
  catch (error)
  {
    outcome.error = error.message.startsWith(`suite ${id}`)
      ? error.message
      : `suite ${id}: ${error.message}`;
  }
  return outcome;
}

export function FailingResults(outcome)
{
  return outcome.results.filter(result => !result.ok);
}

export function SuitePassed(outcome)
{
  return !outcome.error && FailingResults(outcome).length === 0;
}

export function FailNamesShown(registry)
{
  const value = registry?.[RUNNER_KEY]?.[FAIL_NAMES_FIELD];
  if (!Number.isSafeInteger(value) || value < 1)
  {
    throw new Error(
      `tests/registry.json runner.${FAIL_NAMES_FIELD} must be a positive whole number`,
    );
  }
  return value;
}

// One report line per suite, the shape the core lane prints: `PASS|FAIL|SKIP  <id>: …`.
export function SuiteLine(outcome, shown)
{
  if (outcome.skipped)
  {
    return `SKIP  ${outcome.id}: ${outcome.reason}`;
  }
  if (outcome.error)
  {
    return `FAIL  ${outcome.error}`;
  }
  const failing = FailingResults(outcome);
  const checked = `${outcome.id}: ${outcome.results.length} checked`;
  if (!failing.length)
  {
    return `PASS  ${checked}`;
  }
  const names = failing.slice(0, shown).map(result => result.name).join(NAME_JOINER);
  const more = failing.length > shown
    ? ` and ${failing.length - shown} more`
    : '';
  return `FAIL  ${checked}, ${failing.length} failed: ${names}${more}`;
}
