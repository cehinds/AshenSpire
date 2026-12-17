// tests/checkers/enemiesMatchJson.mjs — each Core enemy in a real fight has its JSON's numbers.
// For each level the profile's level table gives a tier, a fight is built and compared by field.

import { isDeepStrictEqual } from 'node:util';
import { characterSettings } from '../../engine/kernel/gameConfig.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunState } from '../../src/model/state.js';
import { GameProfile, GameRegistries } from './gameRegistries.mjs';
import { EnemyFightFields, ExpectedEnemy } from './enemyFight.mjs';
import { EnemySheetRow } from './enemySheetRow.mjs';

const ENEMIES_CONFIG = 'enemies';
const GAME_CONFIG = 'game';
const NAME_SEPARATOR = ' › ';
const STEP_PREFIX = 'step';
const FIRST_FLOOR = 1;
const BOSS_STEP_INDEX = 0;
const MISSING_DETAIL = 'the game profile has no enemy with this id';

function enemySheets(configs)
{
    return (configs[ENEMIES_CONFIG] ?? []).map((entry) =>
    {
        if (entry.error || !entry.data)
        {
            throw new Error(`enemy sheet ${entry.path} is not valid JSON: ${entry.error}`);
        }
        return entry.data;
    }).filter(EnemySheetRow.IsEnemySheet);
}

// One fight per act and floor step the tier's level table holds; a boss has one level per act.
function levelPoints(settings, tier)
{
    const scaling = settings.enemyLevelScaling;
    return Object.entries(scaling.levels).flatMap(([actKey, tiers], actIndex) =>
    {
        const levels = tiers[tier];
        const steps = Array.isArray(levels)
            ? [...levels.keys()]
            : [BOSS_STEP_INDEX];
        return steps.map(step => ({
            label: `${actKey}${NAME_SEPARATOR}${STEP_PREFIX}${step}`,
            act: actIndex + 1,
            floor: FIRST_FLOOR + step * scaling.floorsPerStep,
        }));
    });
}

function fightAt(
    game,
    criteria,
    enemyId,
    point,
)
{
    const run = createRunState({
        registries: game.registries,
        classId: criteria.classId,
        seed: criteria.seed,
    });
    run.actNumber = point.act;
    run.floor = point.floor;
    return createRunCombat({
        registries: game.registries,
        run,
        rng: createRng(criteria.seed),
        enemyIds: [enemyId],
    });
}

function fieldResults(
    prefix,
    fields,
    actual,
    expected,
)
{
    return fields.map(field => ({
        name: `${prefix}${field}`,
        ok: isDeepStrictEqual(actual[field], expected[field]),
        detail: `game ${JSON.stringify(actual[field])}, JSON ${JSON.stringify(expected[field])}`,
    }));
}

function pointResults(
    game,
    criteria,
    row,
    point,
)
{
    const prefix = `${row.id}${NAME_SEPARATOR}${point.label}${NAME_SEPARATOR}`;
    const combat = fightAt(
        game,
        criteria,
        row.id,
        point,
    );
    const [enemy] = combat.enemies;
    const actual = EnemyFightFields(
        combat,
        enemy,
        row,
    );
    const expected = ExpectedEnemy(
        combat,
        enemy,
        row,
        point,
    );
    return fieldResults(
        prefix,
        criteria.fields,
        actual,
        expected,
    );
}

function missingResults(
    sheet,
    settings,
    fields,
)
{
    return levelPoints(settings, EnemySheetRow.TierOf(sheet)).flatMap(point =>
        fields.map(field => ({
            name: `${sheet.id}${NAME_SEPARATOR}${point.label}${NAME_SEPARATOR}${field}`,
            ok: false,
            detail: MISSING_DETAIL,
        }))
    );
}

function sheetResults(
    game,
    settings,
    criteria,
    sheet,
)
{
    if (!game.profile.content.enemies.some(row => row.id === sheet.id))
    {
        return missingResults(
            sheet,
            settings,
            criteria.fields,
        );
    }
    const row = EnemySheetRow.Build(
        sheet,
        game.profile,
        settings,
    );
    return levelPoints(settings, row.tier)
        .flatMap(point =>
            pointResults(
                game,
                criteria,
                row,
                point,
            )
        );
}

function validatedCriteria(criteria)
{
    if (!Array.isArray(criteria.fields) || !criteria.fields.length)
    {
        throw new Error('criteria.fields must list the enemy fields to compare');
    }
    if (typeof criteria.classId !== 'string' || !Number.isSafeInteger(criteria.seed))
    {
        throw new Error('criteria.classId and criteria.seed name the run each fight is built from');
    }
}

export function Check({ configs, criteria })
{
    validatedCriteria(criteria);
    const game = {
        profile: GameProfile(configs, GAME_CONFIG),
        registries: GameRegistries(configs, GAME_CONFIG),
    };
    const settings = characterSettings(game.profile.modules);
    if (!settings?.enemyLevelScaling)
    {
        throw new Error('the game profile has no characters.enemyLevelScaling level table');
    }
    return enemySheets(configs)
        .flatMap(sheet =>
            sheetResults(
                game,
                settings,
                criteria,
                sheet,
            )
        );
}
