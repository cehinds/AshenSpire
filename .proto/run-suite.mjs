import { readFileSync } from 'node:fs';
import { RunSuite, SuiteLine } from '../tests/checkers/suites.mjs';
const root = new URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const registry = JSON.parse(readFileSync(new URL('../tests/registry.json', import.meta.url), 'utf8'));
for (const id of process.argv.slice(2))
{
  const started = Date.now();
  const outcome = RunSuite(id, registry.suites[id], root);
  console.log(SuiteLine(outcome, 20), `${Date.now() - started}ms`);
  for (const result of outcome.results.filter(item => !item.ok || item.info)) console.log(' ', result.name, result.detail);
}
