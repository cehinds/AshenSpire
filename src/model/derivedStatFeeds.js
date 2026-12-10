// The modifiers a custom derived stat feeds into the fight (its row's `feeds: { target, per }`).
import { CustomRuleIdsOf } from './derivedStatCustomRows.js';
import { entityModifiers as config } from '../content/generated/entityModifiers.js';

const FEED_OP = config.ops.add;
const POOL_TARGETS = {
    hp: config.targets.poolHp,
    stamina: config.targets.poolStamina,
    mana: config.targets.poolMana,
    draw: config.targets.poolDraw,
};

function feedOf(rows, stats, id)
{
    const row = rows[id];
    const value = stats[id];
    if (!row?.feeds || row.enabled === false || !Number.isFinite(value))
    {
        return null;
    }
    return {
        target: row.feeds.target,
        op: FEED_OP,
        delta: value * row.feeds.per,
    };
}

/**
 * The additive modifiers the entity's custom stats feed; only an entity carrying
 * `derivedStats` (the fight's player) feeds anything, so enemies never do.
 * @param {object} ctx The combat.
 * @param {object} entity The entity whose modifiers are collected.
 * @returns {object[]} Synthesized modifiers, in row order.
 */
export function FeedModifiersOf(ctx, entity)
{
    const stats = entity?.derivedStats;
    const table = ctx?.derivedStatRuleSnapshot?.rules;
    if (!stats || !table)
    {
        return [];
    }
    return CustomRuleIdsOf(table)
        .map(id => feedOf(table.rules, stats, id))
        .filter(Boolean);
}

/**
 * What the entity's custom stats added to each pool this fight, so a fight end can hand the run
 * the un-fed maxima (feeds are fight-scoped).
 * @param {object} ctx The combat.
 * @param {object} entity The player.
 * @returns {object} Whole amounts by pool id (hp, stamina, mana, draw); 0 when nothing feeds it.
 */
export function FeedPoolDeltas(ctx, entity)
{
    const feeds = FeedModifiersOf(ctx, entity);
    return Object.fromEntries(Object.entries(POOL_TARGETS).map(([pool, target]) => [
        pool,
        Math.trunc(feeds
            .filter(feed => feed.target === target)
            .reduce((total, feed) => total + feed.delta, 0)),
    ]));
}
