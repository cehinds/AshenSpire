// src/model/profileHandRules.js — the hand and draw rules a game profile deals, read from the
// cards module's on/off `handRules` list. Every read of that list goes through ProfileHandRules.

import { GameModuleDefaults } from './gameProfile.js';
import { IsRowActive } from '../../engine/core/features/optionLists.js';
import { ConfiguredCombat, configuredModule } from './profileModule.js';
import vocabulary from './profileHandRules.json' with { type: 'json' };

const {
    module: CARDS_MODULE,
    listKey: LIST_KEY,
    flag: FLAG,
    countKey: COUNT_KEY,
    rows: ROW,
} = vocabulary;

export const DRAW_MODE = Object.freeze(vocabulary.drawModes);

export const OVERDRAW = Object.freeze(vocabulary.overdraw);

const { drawModeByRows: DRAW_MODE_BY_ROWS, drawModeKeySeparator: KEY_SEPARATOR } = vocabulary;

// A resolved module object is frozen and never changes, so its rules are read once.
const rulesByModule = new WeakMap();

function mergedRows(cards)
{
    const defaults = GameModuleDefaults(CARDS_MODULE)?.[LIST_KEY] ?? {};
    const authored = cards?.[LIST_KEY] ?? {};
    const rowIds = new Set([
        ...Object.keys(defaults),
        ...Object.keys(authored),
    ]);
    return new Map([...rowIds].map(id => [
        id,
        {
            ...defaults[id],
            ...authored[id],
        },
    ]));
}

function rowReaders(rowsById)
{
    const isActive = id => rowsById.has(id) && IsRowActive(rowsById.get(id), FLAG);
    const countWhenActive = id => (isActive(id)
        ? rowsById.get(id)[COUNT_KEY] ?? 0
        : null);
    return {
        isActive,
        countWhenActive,
    };
}

function buildRules(cards)
{
    const { isActive, countWhenActive } = rowReaders(mergedRows(cards));
    const modeKey = [
        isActive(ROW.refillHand),
        isActive(ROW.drawAmount),
    ].join(KEY_SEPARATOR);
    return {
        drawMode: DRAW_MODE_BY_ROWS[modeKey],
        overdraw: isActive(ROW.overdrawDiscards)
            ? OVERDRAW.discard
            : OVERDRAW.skip,
        openingHand: countWhenActive(ROW.openingHand),
        mulligan: countWhenActive(ROW.mulligan),
        retain: isActive(ROW.retainHand),
        retainCap: countWhenActive(ROW.retainCap),
        shuffleHand: isActive(ROW.shuffleHandBack),
        reshuffle: isActive(ROW.reshuffleWhenEmpty),
        roundShuffle: isActive(ROW.reshuffleEveryRound),
    };
}

/**
 * The hand rules a configured fight plays by, under the legacy hand rules' key names
 * (`drawMode`, `retain`, `shuffleHand`, `reshuffle`). Null when the fight is not configured
 * or its cards module is off.
 * @param {object} ctx The combat, or any subject that carries a game profile.
 * @returns {object|null} The rules, or null.
 */
export function ProfileHandRules(ctx)
{
    if (!ConfiguredCombat(ctx))
    {
        return null;
    }
    const cards = configuredModule(ctx, CARDS_MODULE);
    if (!cards)
    {
        return null;
    }
    if (!rulesByModule.has(cards))
    {
        rulesByModule.set(cards, buildRules(cards));
    }
    return rulesByModule.get(cards);
}

/**
 * Whether a draw stops once the hand holds its hand size. A legacy fight with hand rules always
 * stops; a configured fight stops unless its Overdraw row discards the extra cards.
 * @param {object} ctx The combat.
 * @returns {boolean} True when a full hand ends the draw.
 */
export function DrawStopsAtHandMax(ctx)
{
    const rules = ProfileHandRules(ctx);
    if (rules)
    {
        return rules.overdraw === OVERDRAW.skip;
    }
    return Boolean(ctx.handRules);
}

/**
 * Whether an empty draw pile takes the discard pile back in.
 * @param {object} ctx The combat.
 * @returns {boolean} True when the discard may be reshuffled into the draw pile.
 */
export function ReshuffleOnEmpty(ctx)
{
    const rules = ProfileHandRules(ctx);
    if (rules)
    {
        return rules.reshuffle;
    }
    return ctx.handRules?.reshuffle !== false;
}

// How many cards a draw mode deals: the Draw stat, the room left in the hand, or both.
const DRAW_COUNT_BY_MODE = Object.freeze({
    [DRAW_MODE.fill]: (drawStat, room) => room,
    [DRAW_MODE.fixed]: (drawStat, room) => Math.min(drawStat, room),
    [DRAW_MODE.uncapped]: drawStat => drawStat,
});

/**
 * The cards one draw deals under the hand rules: the opening hand row on the first draw, else
 * the draw mode's count. The engine deals it and the Studio preview shows it, so both agree.
 * @param {object} rules The rules from ProfileHandRules.
 * @param {object} deal The Draw stat, the room left in the hand and whether this is the first draw.
 * @returns {number} The number of cards.
 */
export function ProfileDrawCount(rules, { drawStat, room, opening })
{
    const isOpeningDraw = opening && rules.openingHand !== null;
    const wanted = isOpeningDraw
        ? rules.openingHand
        : drawStat;
    const countFor = isOpeningDraw
        ? DRAW_COUNT_BY_MODE[DRAW_MODE.fixed]
        : DRAW_COUNT_BY_MODE[rules.drawMode];

    return countFor(wanted, room);
}
