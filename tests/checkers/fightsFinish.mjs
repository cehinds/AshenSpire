// tests/checkers/fightsFinish.mjs — headless fights for each class end without a crash in time.
// Classes come from the classes config; seeds, enemies or an encounter pool and limits from criteria.

import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { PlayFight } from './fightBot.mjs';
import { SingleData } from './load.mjs';

const CLASSES_CONFIG = 'classes';
const NAME_SEPARATOR = ' › ';
const SEED_LABEL = 'seed';
const ENEMY_JOINER = '+';

function classIds(configs)
{
  return SingleData(configs, CLASSES_CONFIG).map(entry => entry.id);
}

// Each fight is one enemy from criteria.enemies, or one encounter of criteria.pool.
function fightList(registries, criteria)
{
  const single = (criteria.enemies ?? []).map(enemyId => ({
    id: enemyId,
    enemyIds: [enemyId],
  }));
  const pooled = criteria.pool
    ? registries.encounters.all().filter(encounter => encounter.pool === criteria.pool)
    : [];
  return [
    ...single,
    ...pooled.map(encounter => ({
      id: encounter.id,
      enemyIds: encounter.enemies,
    })),
  ];
}

function outcomeDetail(outcome, limits)
{
  if (outcome.result)
  {
    return `${outcome.result} on turn ${outcome.turn}`;
  }
  return `still open on turn ${outcome.turn} after ${outcome.actions} actions`
    + ` (turn limit ${limits.turnLimit}, action limit ${limits.actionLimit})`;
}

function fightResult(context, classId, seed, fight)
{
  const name = [
    classId,
    `${SEED_LABEL} ${seed}`,
    fight.id,
  ].join(NAME_SEPARATOR);
  try
  {
    const outcome = PlayFight({
      ...context,
      classId,
      seed,
      enemyIds: fight.enemyIds,
    });
    return {
      name,
      ok: Boolean(outcome.result),
      detail: outcomeDetail(outcome, context.limits),
    };
  }
  catch (error)
  {
    return {
      name,
      ok: false,
      detail: `crashed against ${fight.enemyIds.join(ENEMY_JOINER)}: ${error.message}`,
    };
  }
}

function fightContext(criteria)
{
  return {
    registries: createRegistries(contentBundle),
    limits: {
      turnLimit: criteria.turnLimit,
      actionLimit: criteria.actionLimit,
    },
    refusals: (criteria.refusals ?? []).map(source => new RegExp(source)),
  };
}

export function Check({ configs, criteria })
{
  const context = fightContext(criteria);
  const fights = fightList(context.registries, criteria);
  return classIds(configs).flatMap(classId => criteria.seeds.flatMap(seed => fights
    .map(fight => fightResult(context, classId, seed, fight))));
}
