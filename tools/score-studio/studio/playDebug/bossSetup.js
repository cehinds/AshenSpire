// The Fight setup record a described fight becomes. Pure: the game's description and Studio's
// recording come in, a record goes out, and nothing here reads the page.
import config from './playBoss.json' with { type: 'json' };
import fightConfig from '../../../../src/dev/fightSetup.json' with { type: 'json' };

const NONE = 0;

function whenWhole(value)
{
    return Number.isInteger(value) && value > NONE
        ? value
        : undefined;
}

function statusLines(statuses)
{
    return (statuses ?? []).map((row) => ({ ...row }));
}

// An enemy's HP is its own to save when it is hurt, or its full HP is not one its sheet rolls.
function hpIsOverride(enemy)
{
    if (enemy.hp < enemy.maxHp)
    {
        return true;
    }
    const sheet = enemy.sheetHp;
    if (sheet === null || sheet === undefined)
    {
        return false;
    }
    const [low, high = low] = [].concat(sheet);
    return enemy.maxHp < low || enemy.maxHp > high;
}

function enemyLines(enemies)
{
    return enemies.map((own) => ({
        enemy: own.enemy,
        count: 1,
        ...(own.row
            ? { row: own.row }
            : {}),
        ...(hpIsOverride(own)
            ? { hp: own.hp }
            : {}),
        ...(hpIsOverride(own) && own.maxHp !== own.hp
            ? { maxHp: own.maxHp }
            : {}),
        // Always saved: a saved list is the enemy's whole set, so an empty one clears the rest.
        statuses: statusLines(own.statuses),
    }));
}

function battlefieldOf(params)
{
    const scene = params?.[config.setup.sceneParam];
    const time = params?.[config.setup.timeParam];
    const weather = params?.[config.setup.weatherParam];
    const found = { scene, time, weather };
    return Object.values(found).some(Boolean)
        ? { battlefield: Object.fromEntries(Object.entries(found).filter(([, value]) => value)) }
        : {};
}

function rulesOf(rules)
{
    const known = {
        combatVersion: fightConfig.combatVersions.includes(rules?.combatVersion)
            ? rules.combatVersion
            : undefined,
        reactionVersion: fightConfig.reactionVersions.includes(rules?.reactionVersion)
            ? rules.reactionVersion
            : undefined,
    };
    return Object.values(known).some((value) => value !== undefined)
        ? {
            rules: Object.fromEntries(
                Object.entries(known).filter(([, value]) => value !== undefined),
            ),
        }
        : {};
}

// The player's hp and energy as the fight stood; energy can be 0, so only a whole number counts.
function currentOf(pools)
{
    return Object.fromEntries(
        fightConfig.playerCurrentFields
            .filter((field) => Number.isInteger(pools?.[field]) && pools[field] >= NONE)
            .map((field) => [field, pools[field]]),
    );
}

/**
 * The Fight setup record for a described fight. \`recording\` gives the seed and the address
 * parameters (scene, time, weather); id and name come from the caller. Pure.
 */
export function FightSetupOf(description, recording, id, name)
{
    return {
        id,
        name,
        player: {
            class: description.classId,
            deck: description.deck,
            // An empty hand is saved as [], so loading deals no cards rather than a normal hand.
            ...(Array.isArray(description.hand)
                ? { startingHand: description.hand }
                : {}),
            ...(whenWhole(description.pools?.maxHp) ? { maxHp: description.pools.maxHp } : {}),
            ...(whenWhole(description.pools?.maxMana)
                ? { maxMana: description.pools.maxMana }
                : {}),
            ...(whenWhole(description.pools?.maxStamina)
                ? { maxStamina: description.pools.maxStamina }
                : {}),
            ...currentOf(description.pools),
            // The player's whole set of totals, absolute; an empty list clears the rest.
            statusTotals: statusLines(description.statuses),
        },
        enemies: enemyLines(description.enemies),
        ...battlefieldOf(recording?.params),
        seed: {
            mode: config.setup.seedMode,
            value: String(recording?.seed ?? ''),
        },
        ...rulesOf(description.rules),
    };
}
