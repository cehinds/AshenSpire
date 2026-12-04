// Each dock module stays small enough to read: one concern, under 400 lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCK_DIR = fileURLToPath(new URL('../tools/score-studio/studio/dock/', import.meta.url));
const MAX_LINES = 400;

test('no dock module is longer than 400 lines', () =>
{
  const files = readdirSync(DOCK_DIR).filter((name) => name.endsWith('.js'));
  assert.ok(files.length > 20);
  const long = files
    .map((name) => [name, readFileSync(join(DOCK_DIR, name), 'utf8').split('\n').length])
    .filter(([, lines]) => lines > MAX_LINES);
  assert.deepEqual(long, []);
});
