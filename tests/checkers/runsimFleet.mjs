// tests/checkers/runsimFleet.mjs — runs one tools/runsim.mjs fleet and reads each class's wins.
// A fleet is memoised by its arguments, so checker cases that share a fleet spawn it once.

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { completedFleet } from '../../tools/runsim-selftest-policy.mjs';

export const RunsimPath = 'tools/runsim.mjs';
const TEXT_ENCODING = 'utf8';
const MILLISECONDS_PER_SECOND = 1000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const WINS_LINE = /^(\S+)\s+full-run wins\s+(\d+)\/(\d+)/gm;
const OUTPUT_TAIL_CHARACTERS = 400;

const fleetMemo = new Map();

function fleetRows(stdout)
{
  const rows = new Map();
  for (const match of stdout.matchAll(WINS_LINE))
  {
    rows.set(match[1], {
      wins: Number(match[2]),
      runs: Number(match[3]),
    });
  }
  return rows;
}

function spawnFleet(root, runsPerClass, timeoutSeconds)
{
  const result = spawnSync(process.execPath, [
    resolve(root, RunsimPath),
    String(runsPerClass),
  ], {
    cwd: root,
    encoding: TEXT_ENCODING,
    timeout: timeoutSeconds * MILLISECONDS_PER_SECOND,
    maxBuffer: MAX_OUTPUT_BYTES,
  });
  if (!completedFleet(result))
  {
    const tail = String(result.stdout ?? '').slice(-OUTPUT_TAIL_CHARACTERS);
    const reason = result.error?.message ?? `exit ${result.status}`;
    const command = `${RunsimPath} ${runsPerClass}`;
    throw new Error(`${command} did not finish a clean fleet (${reason}): ${tail}`);
  }
  return fleetRows(result.stdout);
}

// Each class's { wins, runs } by its runsim display name, over runsPerClass fixed fleet seeds.
export function RunsimFleet(root, runsPerClass, timeoutSeconds)
{
  const key = `${root}|${runsPerClass}`;
  if (!fleetMemo.has(key))
  {
    fleetMemo.set(key, spawnFleet(root, runsPerClass, timeoutSeconds));
  }
  return fleetMemo.get(key);
}
