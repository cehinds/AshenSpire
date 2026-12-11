// What the derived pools gain or lose when passive modifiers move the attributes they are priced
// from, so HP, SP, MP and draw read the same effective attributes combat does.
import { ChannelRowValue } from './channelRowValue.js';

const NO_CHANGE = Object.freeze({});

function statChange(ctx, entity, stat, effective)
{
    const held = ChannelRowValue(ctx, entity, stat, entity.attributes || NO_CHANGE);
    const moved = ChannelRowValue(ctx, entity, stat, effective);

    return [stat, moved - held];
}

/**
 * @param {object} ctx The combat.
 * @param {object} entity The player or an enemy.
 * @param {object} effective The entity's attributes with passive modifiers applied.
 * @param {string[]} stats The derived-stat rows the pools follow (entityModifiers.derivedPoolStats).
 * @returns {object} Change in each derived stat by id; empty when the attributes did not move.
 */
export function PassiveDerivedChanges(ctx, entity, effective, stats)
{
    if (effective === entity.attributes)
    {
        return NO_CHANGE;
    }

    return Object.fromEntries(stats.map((stat) => statChange(ctx, entity, stat, effective)));
}
