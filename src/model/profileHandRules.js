// src/model/profileHandRules.js — the hand and draw rules a game profile deals, read from the
// cards module's on/off `handRules` list. Every read of that list goes through ProfileHandRules.

import { gameProfileCatalog } from '../content/generated/gameProfiles.js';
import { ConfiguredCombat, configuredModule } from './profileModule.js';

const CARDS_MODULE = 'cards';

const ROW = Object.freeze({
    refillHand: 'refillHand',
    drawAmount: 'drawAmount',
    overdrawDiscards: 'overdrawDiscards',
    openingHand: 'openingHand',
    mulligan: 'mulligan',
    retainHand: 'retainHand',
    retainCap: 'retainCap',
    shuffleHandBack: 'shuffleHandBack',
    reshuffleWhenEmpty: 'reshuffleWhenEmpty',
    reshuffleEveryRound: 'reshuffleEveryRound',
});

export const DRAW_MODE = Object.freeze({
    fill: 'fill',
    fixed: 'fixed',
    uncapped: 'uncapped',
});

export const OVERDRAW = Object.freeze({
    discard: 'discard',
    skip: 'skip',
});

// Keyed by "refill on, amount on": neither row on refills, as the Draw stat is then not in use.
const DRAW_MODE_BY_ROWS = Object.freeze({
    'false,false': DRAW_MODE.fill,
    'true,false': DRAW_MODE.fill,
    'true,true': DRAW_MODE.fixed,
    'false,true': DRAW_MODE.uncapped,
});

// A resolved module object is frozen and never changes, so its rules are read once.
const rulesByModule = new WeakMap();

function defaultRows()
{
    const defaults = gameProfileCatalog.modules?.[CARDS_MODULE]?.defaults;
    return defaults?.handRules?.rows || [];
}

function mergedRows(cards)
{
    const authored = cards?.handRules?.rows || [];
    const rowsById = new Map();
    for (const row of [...defaultRows(), ...authored])
    {
        rowsById.set(row.id, {
            ...rowsById.get(row.id),
            ...row,
        });
    }
    return rowsById;
}

function rowReaders(rowsById)
{
    const isActive = id => rowsById.get(id)?.active === true;
    const countOf = id => rowsById.get(id)?.count ?? 0;
    const countWhenActive = id => (isActive(id)
        ? countOf(id)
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
    ].join(',');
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
