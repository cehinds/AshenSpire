// tests/helpers/test-shards.mjs — reads runner.shards from tests/registry.json as job matrices.
// Pure functions, so tools/test-matrix.mjs, the runner and the lane tests read one shape.

const SHARD_PATTERN = /^(0|[1-9]\d*)\/([1-9]\d*)$/;
const NOTE_KEY = '$note';
const SHARD_AXIS = 'shard';
const PLATFORM_AXIS = 'os';
const FILE_AXIS = 'file';
const INCLUDE_KEY = 'include';

function shardsError(detail)
{
  return new Error(`tests/registry.json runner.shards: ${detail}`);
}

function isPlainObject(value)
{
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function withoutNote(record)
{
  return Object.entries(record).filter(([key]) => key !== NOTE_KEY);
}

function shardList(label, list)
{
  if (!Array.isArray(list) || list.length === 0)
  {
    throw shardsError(`${label} must be a nonempty list of "index/count" shards`);
  }
  for (const shard of list)
  {
    if (!ParseShard(shard))
    {
      throw shardsError(`${label} has ${JSON.stringify(shard)}, not an "index/count" shard`);
    }
  }
  if (new Set(list).size !== list.length)
  {
    throw shardsError(`${label} lists a shard twice`);
  }
  return [...list];
}

function platformShards(job, platforms)
{
  const entries = withoutNote(platforms);
  if (entries.length === 0)
  {
    throw shardsError(`${job} must name at least one platform`);
  }
  return new Map(entries.map(([platform, list]) =>
  {
    const label = `${job}.${platform}`;
    return [platform, shardList(label, list)];
  }));
}

function shardPlan(job, value)
{
  if (Array.isArray(value))
  {
    return {
      shards: shardList(job, value),
      platforms: null,
    };
  }
  if (!isPlainObject(value))
  {
    throw shardsError(`${job} must be a shard list or a map of platform to shard list`);
  }
  return {
    shards: null,
    platforms: platformShards(job, value),
  };
}

// "index/count" with index below count, or null; the same rule run-node.mjs --shard applies.
export function ParseShard(text)
{
  const match = typeof text === 'string'
    ? SHARD_PATTERN.exec(text)
    : null;
  if (!match)
  {
    return null;
  }
  const index = Number(match[1]);
  const count = Number(match[2]);
  if (!Number.isSafeInteger(count) || index >= count)
  {
    return null;
  }
  return {
    index,
    count,
  };
}

export function ShardPlans(shards)
{
  if (!isPlainObject(shards))
  {
    throw shardsError('is missing; the workflows will not guess their shards');
  }
  return new Map(withoutNote(shards).map(([job, value]) => [job, shardPlan(job, value)]));
}

export function JobMatrix(plan)
{
  if (plan.shards)
  {
    return { [SHARD_AXIS]: [...plan.shards] };
  }
  const rows = [...plan.platforms].flatMap(([platform, list]) =>
    list.map(shard => ({
      [PLATFORM_AXIS]: platform,
      [SHARD_AXIS]: shard,
    }))
  );
  return { [INCLUDE_KEY]: rows };
}

export function LaneMatrix(lane)
{
  return { [FILE_AXIS]: [...lane.keys()] };
}
