#!/usr/bin/env node
// tools/test-matrix.mjs — prints one workflow job's matrix JSON from tests/registry.json.
// `<job>` reads runner.shards; `--lane <name>` reads runner.lanes; `--github-output <key>` saves it.

import { appendFileSync } from 'node:fs';
import { LoadRunnerSettings } from '../tests/helpers/test-registry-file.mjs';
import { JobMatrix, LaneMatrix } from '../tests/helpers/test-shards.mjs';

const LANE_FLAG = '--lane';
const OUTPUT_FLAG = '--github-output';
const OUTPUT_FILE_VARIABLE = 'GITHUB_OUTPUT';
const USAGE_EXIT = 2;
const USAGE = [
  'usage: node tools/test-matrix.mjs <job> [--github-output <key>]',
  '       node tools/test-matrix.mjs --lane <lane> [--github-output <key>]',
].join('\n');

function usageError(detail)
{
  return new Error(`${detail}\n${USAGE}`);
}

function flagValue(args, index, flag)
{
  const value = args[index + 1];
  if (!value || value.startsWith('--'))
  {
    throw usageError(`${flag} needs a value`);
  }
  return value;
}

function parseArgs(args)
{
  const options = {
    job: null,
    lane: null,
    outputKey: null,
  };
  for (let index = 0; index < args.length; index++)
  {
    const arg = args[index];
    if (arg === LANE_FLAG || arg === OUTPUT_FLAG)
    {
      const field = arg === LANE_FLAG
        ? 'lane'
        : 'outputKey';
      options[field] = flagValue(args, index, arg);
      index++;
      continue;
    }
    if (options.job || arg.startsWith('--'))
    {
      throw usageError(`unexpected argument ${arg}`);
    }
    options.job = arg;
  }
  if (Boolean(options.job) === Boolean(options.lane))
  {
    throw usageError('name exactly one job or one --lane');
  }
  return options;
}

function laneMatrix(settings, name)
{
  const lane = settings.lanes[name];
  if (!lane)
  {
    const known = Object.keys(settings.lanes).join(', ');
    throw usageError(`runner.lanes has no ${name}; known: ${known}`);
  }
  return LaneMatrix(lane);
}

function jobMatrix(settings, name)
{
  const plan = settings.shards.get(name);
  if (!plan)
  {
    const known = [...settings.shards.keys()].join(', ');
    throw usageError(`runner.shards has no ${name}; known: ${known}`);
  }
  return JobMatrix(plan);
}

function writeGithubOutput(key, text)
{
  const file = process.env[OUTPUT_FILE_VARIABLE];
  if (!file)
  {
    throw usageError(`${OUTPUT_FLAG} needs $${OUTPUT_FILE_VARIABLE}, which only Actions sets`);
  }
  appendFileSync(file, `${key}=${text}\n`);
}

function main(args)
{
  const options = parseArgs(args);
  const settings = LoadRunnerSettings();
  const matrix = options.lane
    ? laneMatrix(settings, options.lane)
    : jobMatrix(settings, options.job);
  const text = JSON.stringify(matrix);
  if (options.outputKey)
  {
    writeGithubOutput(options.outputKey, text);
  }
  console.log(text);
}

try
{
  main(process.argv.slice(2));
}
catch (error)
{
  console.error(error.message);
  process.exit(USAGE_EXIT);
}
