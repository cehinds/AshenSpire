// Reads tests/disabled/card-value-tests.json: tests the runner skips by exact name, and files it skips
// whole when the file's own path is listed as a name.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DISABLED_LIST_PATH = 'tests/disabled/card-value-tests.json';
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;
const SKIP_PATTERN_FLAG = '--test-skip-pattern=';
const BACKSLASH = '\\';

function escapeRegex(text)
{
  return text.replace(REGEX_SPECIAL, '\\$&');
}

/** The disabled list: { reason, files: Set of skipped files, names: exact test names to skip }. */
export function LoadDisabledTests(root)
{
  const path = join(root, DISABLED_LIST_PATH);
  if (!existsSync(path))
  {
    return { reason: '', files: new Set(), names: [] };
  }
  const list = JSON.parse(readFileSync(path, 'utf8'));
  const files = new Set();
  const names = [];
  for (const [file, testNames] of Object.entries(list.tests || {}))
  {
    for (const name of testNames)
    {
      const namesFile = name.split(BACKSLASH).join('/') === file;
      if (namesFile)
      {
        files.add(file);
        continue;
      }
      names.push(name);
    }
  }
  return { reason: list.reason || '', files, names };
}

/** node --test arguments that skip each listed test name exactly. */
export function DisabledSkipArgs(disabled)
{
  return disabled.names.map((name) => `${SKIP_PATTERN_FLAG}^${escapeRegex(name)}$`);
}
