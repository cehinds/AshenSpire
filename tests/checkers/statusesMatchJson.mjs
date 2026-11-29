// tests/checkers/statusesMatchJson.mjs — each proc status in a real fight bursts as its JSON says.
// Expected: the statuses.json row with its fixCoreMechanics.json override merged over it.

import { join } from 'node:path';
import { createRunCombat } from '../../src/engine/runCombat.js';
import { createRng } from '../../src/engine/rng.js';
import { applyStatus } from '../../src/engine/statuses.js';
import { ProjectFeatureParts } from '../../src/model/features/featureCatalog.js';
import { createRunState } from '../../src/model/state.js';
import { LoadFeatureCatalog } from '../../tools/lib/featureSources.mjs';
import { GameRegistries } from './gameRegistries.mjs';
import { SingleData } from './load.mjs';

const STATUSES_CONFIG = 'statuses';
const FIX_CORE_CONFIG = 'fixCore';
const GAME_CONFIG = 'game';
const BURST_EVENT = 'procBurst';
const STACKS_PER_APPLICATION = 1;
const PERCENT = 100;
const NAME_SEPARATOR = ' › ';
const LABEL_SEPARATOR = ' ';
const ACT_PREFIX = 'act';
const FLOOR_PREFIX = 'floor';
const MISSING_DETAIL = 'the game registries have no status with this id';
const NO_BURST_DETAIL = 'no burst within criteria.stackLimit applications';

const Fields = Object.freeze({
  threshold: 'threshold',
  burst: 'burst',
});

function composed(data, catalog, where)
{
  return catalog
    ? ProjectFeatureParts(data, catalog, where)
    : data;
}

// The status rows a Core fight reads: each statuses.json row with its Core override over it.
function jsonStatuses(configs, root, criteria)
{
  const loaded = LoadFeatureCatalog(join(root, criteria.featureSourceDir));
  const catalog = loaded?.catalog ?? null;
  const rows = composed(SingleData(configs, STATUSES_CONFIG), catalog, STATUSES_CONFIG);
  const fixCore = composed(SingleData(configs, FIX_CORE_CONFIG), catalog, FIX_CORE_CONFIG);
  const overrides = fixCore.statuses?.overrides ?? {};
  return rows.map(row => ({
    ...row,
    ...(overrides[row.id] ?? {}),
  }));
}

function expectedBurst(proc, maxHp)
{
  const share = Math.floor((maxHp * proc.burstPercent) / PERCENT);
  return Math.max(proc.burstMin, Math.min(proc.burstMax, share));
}

function fightWith(registries, criteria, holder)
{
  const run = createRunState({
    registries,
    classId: criteria.classId,
    seed: criteria.seed,
  });
  run.actNumber = holder.act;
  run.floor = holder.floor;
  return createRunCombat({
    registries,
    run,
    rng: createRng(criteria.seed),
    enemyIds: [holder.enemyId],
  });
}

function holderLabel(holder)
{
  return `${holder.enemyId}${LABEL_SEPARATOR}${ACT_PREFIX}${holder.act}`
    + `${LABEL_SEPARATOR}${FLOOR_PREFIX}${holder.floor}`;
}

// Applies one stack at a time until the meter bursts; returns the burst event or null.
function firstBurst(combat, holder, statusId, stackLimit)
{
  const start = combat.eventLog.length;
  for (let applied = 0; applied < stackLimit; applied++)
  {
    applyStatus(combat, holder, statusId, STACKS_PER_APPLICATION, combat.player);
    const burst = combat.eventLog.slice(start).find(event => event.type === BURST_EVENT);
    if (burst)
    {
      return burst;
    }
  }
  return null;
}

function result(name, actual, expected)
{
  return {
    name,
    ok: actual === expected,
    detail: `game ${JSON.stringify(actual)}, JSON ${JSON.stringify(expected)}`,
  };
}

function holderResults(registries, criteria, status, holder)
{
  const prefix = `${status.id}${NAME_SEPARATOR}${holderLabel(holder)}${NAME_SEPARATOR}`;
  const combat = fightWith(registries, criteria, holder);
  const [enemy] = combat.enemies;
  const burst = firstBurst(combat, enemy, status.id, criteria.stackLimit);
  if (!burst)
  {
    return Object.values(Fields).map(field => ({
      name: `${prefix}${field}`,
      ok: false,
      detail: NO_BURST_DETAIL,
    }));
  }
  return [
    result(`${prefix}${Fields.threshold}`, burst.threshold, status.proc.threshold),
    result(`${prefix}${Fields.burst}`, burst.amount, expectedBurst(status.proc, enemy.maxHp)),
  ];
}

function statusResults(registries, criteria, status)
{
  if (!registries.statuses.has(status.id))
  {
    return criteria.holders.flatMap(holder => Object.values(Fields).map(field => ({
      name: `${status.id}${NAME_SEPARATOR}${holderLabel(holder)}${NAME_SEPARATOR}${field}`,
      ok: false,
      detail: MISSING_DETAIL,
    })));
  }
  return criteria.holders
    .flatMap(holder => holderResults(registries, criteria, status, holder));
}

function validatedCriteria(criteria)
{
  if (!Array.isArray(criteria.holders) || !criteria.holders.length)
  {
    throw new Error('criteria.holders must list the { enemyId, act, floor } fights to burst in');
  }
  if (typeof criteria.classId !== 'string' || !Number.isSafeInteger(criteria.seed))
  {
    throw new Error('criteria.classId and criteria.seed name the run each fight is built from');
  }
  if (!Number.isSafeInteger(criteria.stackLimit) || typeof criteria.featureSourceDir !== 'string')
  {
    throw new Error('criteria.stackLimit and criteria.featureSourceDir must be set');
  }
}

export function Check({ configs, criteria, root })
{
  validatedCriteria(criteria);
  const registries = GameRegistries(configs, GAME_CONFIG);
  return jsonStatuses(configs, root, criteria)
    .filter(status => status.proc)
    .flatMap(status => statusResults(registries, criteria, status));
}
