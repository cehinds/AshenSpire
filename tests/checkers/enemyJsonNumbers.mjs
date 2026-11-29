// tests/checkers/enemyJsonNumbers.mjs — an enemy's fight level and HP worked out from JSON alone.
// Reads the characters settings tables directly, so a bug in the game's level or HP code shows.

import { EnemyLevelRange } from '../../engine/kernel/gameConfig.js';
import { createRng } from '../../src/engine/rng.js';
import { EnemyHpOverride } from '../../src/model/enemyHpOverride.js';

const HP_STREAM = 'enemyHP';
const HP_POOL = 'hp';
const ACT_KEY_PREFIX = 'act';
const PER_LEVEL_RULE = 'perLevel';
const FIRST_FLOOR = 1;
const MINIMUM_LEVEL = 1;
const MINIMUM_HP = 1;
const UNSCALED = 1;
const HP_MODIFIER = /^self\.hp=([+-]\d+)$/;
// A snapshot without levelRange uses the act table's level alone.
const ABSENT_LEVEL_RANGE = EnemyLevelRange.actTable;

const Rounding = Object.freeze({
    up: Math.ceil,
    nearest: Math.round,
    down: Math.floor,
});

function sum(values)
{
    return values.reduce((total, value) => total + value, 0);
}

// The floor step the level table gives: one per floorsPerStep floors, capped at the row's end.
function levelStep(
    scaling,
    levels,
    floor,
)
{
    const climbed = Math.floor((floor - FIRST_FLOOR) / scaling.floorsPerStep);
    return Math.min(levels.length - 1, Math.max(0, climbed));
}

// levelRange clamp holds the table's level inside the sheet's levelProfile min-max.
function rangedLevel(
    scaling,
    row,
    tableLevel,
)
{
    const mode = scaling.levelRange ?? ABSENT_LEVEL_RANGE;
    const range = row.levelProfile;
    const level = mode === EnemyLevelRange.clamp && range
        ? Math.min(range.max, Math.max(range.min, tableLevel))
        : tableLevel;
    return Math.max(MINIMUM_LEVEL, level);
}

function levelAt(
    scaling,
    row,
    point,
)
{
    const levels = scaling.levels[`${ACT_KEY_PREFIX}${point.act}`]?.[row.tier];
    if (levels === undefined)
    {
        return null;
    }
    if (!Array.isArray(levels))
    {
        return {
            level: rangedLevel(
                scaling,
                row,
                levels,
            ),
            step: scaling.bossSteps ?? 0,
            stepped: false,
        };
    }
    const step = levelStep(
        scaling,
        levels,
        point.floor,
    );
    return {
        level: rangedLevel(
            scaling,
            row,
            levels[step],
        ),
        step,
        stepped: true,
    };
}

function scaled(hp, scale)
{
    if (!Number.isFinite(scale) || scale === UNSCALED)
    {
        return hp;
    }
    return Math.max(MINIMUM_HP, Math.round(hp * scale));
}

function tagPoolHp(row, settings)
{
    return sum((row.tags ?? []).map(tag => settings.tagRules?.[tag]?.pools?.[HP_POOL] ?? 0));
}

function relicHp(row, content)
{
    const relics = new Map((content.enemyRelics ?? []).map(relic => [relic.id, relic]));
    const matches = (row.defaultRelics ?? [])
        .flatMap(entry => relics.get(entry.id)?.modifiers ?? [])
        .map(modifier => HP_MODIFIER.exec(modifier))
        .filter(Boolean);
    return sum(matches.map(match => Number(match[1])));
}

function attributeHp(
    rule,
    attributes,
    round,
)
{
    const shares = Object.entries(rule).filter(([id]) => id !== PER_LEVEL_RULE);
    return sum(shares.map(([id, share]) => round((attributes[id] ?? 0) * share)));
}

// The statRules.hp row at a level: tag pools, attribute shares, per-level HP, then item HP.
function levelRowHp(
    row,
    settings,
    content,
    fight,
)
{
    const round = Rounding[settings.rounding] ?? Rounding.down;
    const rule = settings.statRules[HP_POOL];
    const perLevel = round((fight.level - 1) * (rule[PER_LEVEL_RULE] ?? 0));
    const value = tagPoolHp(row, settings) + attributeHp(
        rule,
        fight.attributes,
        round,
    ) + perLevel;
    const modifier = relicHp(row, content);
    const floor = settings.penaltyFloor?.[HP_POOL] ?? 0;
    return modifier < 0
        ? Math.max(value + modifier, Math.min(value, floor))
        : value + modifier;
}

function isLevelHpTier(settings, tier)
{
    const levels = settings.effectiveLevelByAct?.[tier];
    return Boolean(settings.effectiveLevelHp) && Array.isArray(levels) && levels.length > 0;
}

// One roll on the enemyHP stream over the authored range, then the floor-step HP factor.
function rolledHp(
    row,
    settings,
    levelPoint,
    fight,
)
{
    const override = EnemyHpOverride(row);
    const [low, high] = override === null
        ? fight.hpRange
        : [
            override,
            override,
        ];
    const rolled = createRng(fight.seed).int(
        HP_STREAM,
        low,
        high,
    );
    const stepFactor = levelPoint.stepped && levelPoint.step > 0
        ? UNSCALED + settings.enemyLevelScaling.hpPerStep * levelPoint.step
        : UNSCALED;
    return scaled(rolled, stepFactor);
}

function unscaledHp(
    row,
    settings,
    content,
    levelPoint,
    fight,
)
{
    if (!isLevelHpTier(settings, row.tier))
    {
        return rolledHp(
            row,
            settings,
            levelPoint,
            fight,
        );
    }
    const levelFight = {
        ...fight,
        level: levelPoint.level,
    };
    return EnemyHpOverride(row) ?? levelRowHp(
        row,
        settings,
        content,
        levelFight,
    );
}

// The level and HP the JSON gives a row at one act and floor; `fight` lends only its seed, the
// authored HP range and the attribute totals (checked as their own field).
export function EnemyJsonNumbers({
    row,
    settings,
    content,
    point,
    fight,
})
{
    const levelPoint = levelAt(
        settings.enemyLevelScaling,
        row,
        point,
    );
    if (levelPoint === null)
    {
        return {
            level: null,
            hp: null,
        };
    }
    const hp = unscaledHp(
        row,
        settings,
        content,
        levelPoint,
        fight,
    );
    return {
        level: levelPoint.level,
        hp: scaled(hp, settings.hpScaleByTier?.[row.tier]),
    };
}
