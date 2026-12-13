// Every name a Score Studio module imports from another of its modules is exported there. Code
// that is moved between modules can lose a binding that no unit test loads (the browser does).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../tools/score-studio/', import.meta.url));
const IMPORT = /import\s*\{([^}]*)\}\s*from\s*'(\.[^']*\.js)'/g;
const EXPORT_DECLARATION = /^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm;
const EXPORT_LIST = /(?:^|;)export(?:\s+(?:const|let|var))?\s*\{([^}]*)\}/gm;

function sourceFiles(directory)
{
  return readdirSync(directory).flatMap((name) =>
  {
    const path = join(directory, name);
    if (statSync(path).isDirectory())
    {
      return sourceFiles(path);
    }
    return name.endsWith('.js')
      ? [path]
      : [];
  });
}

function exportedNames(text)
{
  const names = new Set();
  for (const match of text.matchAll(EXPORT_DECLARATION))
  {
    names.add(match[1]);
  }
  for (const match of text.matchAll(EXPORT_LIST))
  {
    for (const item of match[1].split(','))
    {
      const name = item.trim().split(/\s+as\s+/).pop();
      if (name)
      {
        names.add(name);
      }
    }
  }
  return names;
}

test('every named import between Score Studio modules names an export of its target', () =>
{
  const cache = new Map();
  const exportsOf = (path) =>
  {
    if (!cache.has(path))
    {
      const text = readFileSync(path, 'utf8');
      cache.set(path, /^export\s*\*/m.test(text)
        ? null
        : exportedNames(text));
    }
    return cache.get(path);
  };
  const missing = [];
  for (const file of sourceFiles(ROOT))
  {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMPORT))
    {
      const target = resolve(dirname(file), match[2]);
      const names = existsSync(target)
        ? exportsOf(target)
        : null;
      if (!names)
      {
        continue;
      }
      for (const item of match[1].split(','))
      {
        const name = item.trim().split(/\s+as\s+/)[0].trim();
        if (name && !names.has(name))
        {
          missing.push(`${file.slice(ROOT.length)} imports ${name} from ${match[2]}`);
        }
      }
    }
  }
  assert.deepEqual(missing, []);
});
