// src/model/profileDealt.js — what a configured fight deals at an empty hand, for previews.

import vocabulary from './profileDealt.json' with { type: 'json' };
import { ProfileHandSize } from './profileHandSize.js';
import { ProfileHandRules, ProfileDrawCount } from './profileHandRules.js';

export const PROFILE_DEALT_ROWS = Object.freeze(vocabulary.rows);

/**
 * The opening hand, the turn draw and the hand size a configured fight deals at an empty hand.
 * @param {object} ctx The preview context.
 * @param {object} entity The player entity, which carries the derived Draw stat.
 * @returns {{opening: number, turn: number, capacity: number}} The three counts.
 */
export function ProfileDealt(ctx, entity = ctx.player)
{
    const capacity = ProfileHandSize(ctx);
    const drawStat = entity?.drawPerTurn ?? capacity;
    const rules = ProfileHandRules(ctx);
    const deal = (opening) => ProfileDrawCount(rules, {
        drawStat,
        room: capacity,
        opening,
    });

    return {
        opening: deal(true),
        turn: deal(false),
        capacity,
    };
}
