// tests/checkers/fightsFinish.mjs — every class's headless fight with every enemy ends in time.
// Per seed, the player or the enemy must fall, without a throw, within criteria.turnLimit turns.

import { SingleData } from './load.mjs';
import { GameRegistries } from './gameRegistries.mjs';
import { PlayFight } from './headlessFight.mjs';
import { EnemySheetRow } from './enemySheetRow.mjs';

const CLASS_UNLOCKS_CONFIG = 'classUnlocks';
const ENEMIES_CONFIG = 'enemies';
const PROFILE_CONFIG = 'profile';
const NAME_SEPARATOR = ' › ';
const DETAIL_JOINER = '; ';
const LIST_JOINER = ', ';
const CLASSES_FIELD = 'classes';
const ENEMIES_FIELD = 'enemies';

function isWhole(value)
{
    return Number.isSafeInteger(value) && value >= 0;
}

function configuredClassIds(configs)
{
    const unlocks = SingleData(configs, CLASS_UNLOCKS_CONFIG);
    return [
        ...unlocks.initial,
        ...unlocks.sequence,
    ];
}

function configuredEnemyIds(configs)
{
    const entries = configs[ENEMIES_CONFIG] ?? [];
    const broken = entries.find(entry => entry.error || !entry.data?.id);
    if (broken)
    {
        throw new Error(`config ${ENEMIES_CONFIG} (${broken.path}) has no enemy id`);
    }
    return entries
        .filter(entry => EnemySheetRow.IsEnemySheet(entry.data))
        .map(entry => entry.data.id);
}

// criteria[field] narrows the configured ids; a name outside them is a typo, so it fails here.
// Missing or an empty list means every configured id.
function selectedIds(
    criteria,
    field,
    configured,
)
{
    const chosen = criteria[field];
    if (chosen === undefined || (Array.isArray(chosen) && chosen.length === 0))
    {
        return configured;
    }
    const known = new Set(configured);
    const unknown = Array.isArray(chosen)
        ? chosen.filter(id => !known.has(id))
        : [chosen];
    if (unknown.length)
    {
        const names = unknown.join(LIST_JOINER);
        throw new Error(`criteria.${field} must list configured ids; unknown: ${names}`);
    }
    return chosen;
}

function validatedLimits(criteria)
{
    if (!Array.isArray(criteria.seeds) || !criteria.seeds.length || !criteria.seeds.every(isWhole))
    {
        throw new Error('criteria.seeds must be a list of whole-number seeds');
    }
    if (!isWhole(criteria.turnLimit))
    {
        throw new Error('criteria.turnLimit must be a whole number of turns');
    }
    if (!isWhole(criteria.actionLimit) || criteria.actionLimit === 0)
    {
        throw new Error('criteria.actionLimit must be a positive whole number of bot actions');
    }
    return {
        turnLimit: criteria.turnLimit,
        actionLimit: criteria.actionLimit,
    };
}

function fightStatuses(criteria)
{
    return {
        enemy: criteria.enemyStatuses ?? [],
        player: criteria.playerStatuses ?? [],
    };
}

// The problem one seed's fight shows, or '' when it ended.
function seedProblem(fight, seed)
{
    try
    {
        const outcome = PlayFight({
            ...fight,
            seed,
        });
        const spent = `after ${outcome.actions} bot actions`;
        return outcome.result
            ? ''
            : `seed ${seed} still open on turn ${outcome.turn} ${spent}`;
    }
    catch (error)
    {
        return `seed ${seed} threw: ${error.message}`;
    }
}

function pairResult(fight, seeds)
{
    const problems = seeds.map(seed => seedProblem(fight, seed)).filter(Boolean);
    return {
        name: `${fight.classId}${NAME_SEPARATOR}${fight.enemyId}`,
        ok: problems.length === 0,
        detail: problems.length
            ? problems.join(DETAIL_JOINER)
            : `seeds ${seeds.join(LIST_JOINER)} ended`,
    };
}

export function Check({ configs, criteria })
{
    const classIds = selectedIds(
        criteria,
        CLASSES_FIELD,
        configuredClassIds(configs),
    );
    const enemyIds = selectedIds(
        criteria,
        ENEMIES_FIELD,
        configuredEnemyIds(configs),
    );
    const limits = validatedLimits(criteria);
    const statuses = fightStatuses(criteria);
    const registries = GameRegistries(configs, PROFILE_CONFIG);
    return classIds.flatMap(classId => enemyIds.map(enemyId =>
        pairResult({
            registries,
            classId,
            enemyId,
            limits,
            statuses,
        }, criteria.seeds)
    ));
}
