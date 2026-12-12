// src/engine/profileMulligan.js — the Mulligan row of the hand rules: once, before a card is
// played on turn 1, put some of the opening hand back and draw as many.

import { ProfileHandRules } from '../model/profileHandRules.js';
import { DrawCards } from './actions/actionCards.js';
import words from './profileMulligan.json' with { type: 'json' };

const FIRST_TURN = 1;
const {
    phase: PLAYER_PHASE,
    shuffleStream: SHUFFLE_STREAM,
    shuffledEvent: SHUFFLED_EVENT,
    shuffledReason: SHUFFLED_REASON,
    limitToken: LIMIT_TOKEN,
    errors: ERRORS,
} = words;

export const MULLIGAN_INTENT = words.intent;

function mulliganLimit(combat)
{
    const rules = ProfileHandRules(combat);
    if (!rules || rules.mulligan === null)
    {
        throw new Error(ERRORS.off);
    }
    const isOpeningWindow = combat.turn === FIRST_TURN
        && combat.phase === PLAYER_PHASE
        && combat.player.counters.cardsPlayedThisCombat === 0
        && !combat.mulliganUsed;
    if (!isOpeningWindow)
    {
        throw new Error(ERRORS.openingWindow);
    }
    return rules.mulligan;
}

function pickedHandCards(combat, cardInstanceIds, limit)
{
    const isUnique = new Set(cardInstanceIds).size === cardInstanceIds.length;
    const cards = cardInstanceIds.map(id =>
        combat.piles.hand.find(handCard => handCard.instanceId === id)
    );
    if (!isUnique || cards.includes(undefined) || cards.length > limit)
    {
        throw new Error(ERRORS.pick.replace(LIMIT_TOKEN, limit));
    }
    return cards;
}

/** Puts the chosen cards back into the draw pile, shuffles it and draws as many cards. */
export function ApplyMulligan(combat, cardInstanceIds = [])
{
    const limit = mulliganLimit(combat);
    const cards = pickedHandCards(combat, cardInstanceIds, limit);
    combat.mulliganUsed = true;
    if (!cards.length)
    {
        return;
    }
    combat.piles.hand = combat.piles.hand.filter(handCard => !cards.includes(handCard));
    combat.piles.draw.push(...cards);
    combat.piles.draw = combat.rng.shuffle(SHUFFLE_STREAM, combat.piles.draw);
    combat.emit(SHUFFLED_EVENT, {
        size: combat.piles.draw.length,
        reason: SHUFFLED_REASON,
        cardInstanceIds: cards.map(card => card.instanceId),
    });
    DrawCards(combat, cards.length);
}
