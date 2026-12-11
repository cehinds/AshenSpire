import {
    configuredCombat,
    configuredModule,
    refreshProfileRound,
    profileHandSize,
} from './gameProfileCombat.js';
import { projectGameCard } from '../model/gameProfile.js';
import { handDrawCount, handRow, scaledCards } from '../model/handRules.js';
import { resolveCard } from '../model/registries.js';
import { orderedReturn } from '../model/deckRules.js';
import { ProfileHandRules, DRAW_MODE } from '../model/profileHandRules.js';

const CARD_FATE = Object.freeze({
    keep: 'keep',
    discard: 'discard',
    exhaust: 'exhaust',
});
const CARD_KEYWORD = Object.freeze({
    ethereal: 'ethereal',
    retain: 'retain',
});
const COMBAT_EVENT = Object.freeze({
    cardDiscarded: 'cardDiscarded',
    deckShuffled: 'deckShuffled',
});
const DISCARD_REASON = Object.freeze({
    turnEnd: 'turnEnd',
    choice: 'choice',
    handRefresh: 'handRefresh',
});
const SHUFFLE_STREAM = 'shuffle';
const HAND_SIZE_ROW = 'handSize';
const OVERFLOW_DISCARD = 'discard';
const FIRST_TURN = 1;
const EXPANSION_VERSION_RETAINS = 2;
const LEGACY_DRAW_FLOOR = 1;
const PROFILE_DRAW_FLOOR = 0;

// How many cards a draw mode deals: the Draw stat, the room left in the hand, or both.
const DRAW_COUNT_BY_MODE = Object.freeze({
    [DRAW_MODE.fill]: (drawStat, room) => room,
    [DRAW_MODE.fixed]: (drawStat, room) => Math.min(drawStat, room),
    [DRAW_MODE.uncapped]: drawStat => drawStat,
});

function emitCardDiscarded(
    combat,
    card,
    reason,
)
{
    combat.emit(COMBAT_EVENT.cardDiscarded, {
        cardInstanceId: card.instanceId,
        cardId: card.cardId,
        reason,
    });
}

function nextTurnDrawValue(combat)
{
    const drawContext = {
        handSize: combat.piles.hand.length,
        replacements: combat.pendingDiscardDraw || 0,
        level: combat.characterLevel,
    };
    return handDrawCount(
        combat.handRules,
        combat.attributes,
        drawContext,
    ).value;
}

function discardJoinsRefresh(combat)
{
    if (!combat.handRules)
    {
        return false;
    }
    const nextDraw = nextTurnDrawValue(combat);
    const reshuffleAllowed = combat.handRules.reshuffle !== false;
    const discardHasCards = combat.piles.discard.length > 0;
    const drawTooShort = combat.piles.draw.length < nextDraw;
    return reshuffleAllowed && discardHasCards && drawTooShort;
}

function shuffledUnlessOrdered(combat, cards)
{
    return combat.orderedDraw
        ? cards
        : combat.rng.shuffle(SHUFFLE_STREAM, cards);
}

function placeRefreshedCards(
    combat,
    incoming,
    discardJoins,
)
{
    if (discardJoins)
    {
        const onTop = combat.piles.draw;
        combat.piles.draw = [
            ...onTop,
            ...shuffledUnlessOrdered(combat, incoming),
        ];
        return;
    }
    combat.piles.draw.push(...incoming);
    combat.piles.draw = shuffledUnlessOrdered(combat, combat.piles.draw);
}

function emitHandRefresh(
    combat,
    moved,
    discardJoins,
)
{
    const orderedPart = combat.orderedDraw
        ? { ordered: true }
        : {};
    const reshuffledPart = discardJoins
        ? { reshuffledDiscard: true }
        : {};
    combat.emit(COMBAT_EVENT.deckShuffled, {
        size: combat.piles.draw.length,
        reason: DISCARD_REASON.handRefresh,
        cardInstanceIds: moved.map(card => card.instanceId),
        ...orderedPart,
        ...reshuffledPart,
    });
}

// When the draw pile is shorter than the next draw, the discard joins the shuffle so a held
// hand cannot starve the reshuffle; cards already in the draw pile stay on top, unshuffled.
function refreshHandIntoDraw(combat, cards)
{
    const discardJoins = discardJoinsRefresh(combat);
    if (!cards.length && !discardJoins)
    {
        return;
    }
    const moved = discardJoins
        ? [
            ...cards,
            ...combat.piles.discard,
        ]
        : cards;
    if (discardJoins)
    {
        combat.piles.discard.length = 0;
    }
    // The explicit Play in deck order mode keeps its no-randomness contract.
    const incoming = combat.orderedDraw
        ? orderedReturn(moved, combat.orderedDraw.order)
        : moved;
    placeRefreshedCards(
        combat,
        incoming,
        discardJoins,
    );
    emitHandRefresh(
        combat,
        moved,
        discardJoins,
    );
}

function retainedByProposal(combat, card)
{
    const changes = card.proposalChanges;
    if (!changes?.retain)
    {
        return false;
    }
    const retainUntilTurn = changes.retainUntilTurn ?? combat.turn;
    return retainUntilTurn >= combat.turn;
}

function retainedForCombat(combat, card)
{
    return combat.player.combatRetainedCards?.includes(card.instanceId);
}

function configuredCardFate(combat, card)
{
    const definition = projectGameCard(combat, card) || resolveCard(combat.registries, card);
    const keywords = definition.keywords || [];
    if (keywords.includes(CARD_KEYWORD.ethereal))
    {
        return CARD_FATE.exhaust;
    }
    // A Retain card (keyword, from the card or an upgrade) stays in hand in Core too; the
    // Keep the hand row keeps every other card.
    const keepsWholeHand = ProfileHandRules(combat)?.retain === true;
    return keywords.includes(CARD_KEYWORD.retain) || keepsWholeHand
        ? CARD_FATE.keep
        : CARD_FATE.discard;
}

function emptyDiscardPlan()
{
    return {
        cards: [],
        minimum: 0,
        maximum: 0,
        prompt: false,
    };
}

function discardMaximum(
    combat,
    cards,
    minimum,
    handIsFull,
)
{
    if (handIsFull)
    {
        return cards.length;
    }
    const optionalLimit = combat.handRules.retain && combat.handRules.promptDiscard
        ? combat.handRules.discardLimit
        : 0;
    return Math.min(cards.length, Math.max(minimum, optionalLimit));
}

function hasOnlyEligibleIds(plan, ids)
{
    const isUnique = new Set(ids).size === ids.length;
    const isEligible = ids.every(id => plan.cards.some(handCard => handCard.instanceId === id));
    return isUnique && isEligible;
}

// A configured fight's cards that do not stay: the whole deck is shuffled every round, or the
// hand shuffles back into the draw pile, or (false) they fall through to the discard pile.
function returnProfileHand(combat, cards)
{
    const rules = ProfileHandRules(combat);
    if (!rules)
    {
        return false;
    }
    if (refreshProfileRound(combat, cards))
    {
        return true;
    }
    if (!rules.shuffleHand)
    {
        return false;
    }
    refreshHandIntoDraw(combat, cards);
    return true;
}

/**
 * Limit the cards a configured fight keeps in hand: the surplus past the Limit cards kept row
 * leaves with the cards that were not kept.
 */
export function CapRetainedHand(combat, keep, toDiscard)
{
    const cap = ProfileHandRules(combat)?.retainCap ?? null;
    if (cap === null || keep.length <= cap)
    {
        return;
    }
    toDiscard.push(...keep.splice(cap));
}

/** Return only ordinary unplayed cards; played/forced discards stay discarded. */
export function ReturnUnplayedCards(combat, cards)
{
    if (configuredCombat(combat) && returnProfileHand(combat, cards))
    {
        return;
    }
    if (combat.handRules?.shuffleHand)
    {
        refreshHandIntoDraw(combat, cards);
        return;
    }
    for (const card of cards)
    {
        combat.piles.discard.push(card);
        emitCardDiscarded(
            combat,
            card,
            DISCARD_REASON.turnEnd,
        );
    }
}

function profileTurnDraw(combat, opening)
{
    const rules = ProfileHandRules(combat);
    if (!rules)
    {
        return combat.handMax;
    }
    const room = Math.max(0, combat.handMax - combat.piles.hand.length);
    const drawStat = combat.drawPerTurn ?? combat.player.drawPerTurn;
    const isOpeningDraw = opening && rules.openingHand !== null;
    const wanted = isOpeningDraw
        ? rules.openingHand
        : drawStat;
    const countFor = isOpeningDraw
        ? DRAW_COUNT_BY_MODE[DRAW_MODE.fixed]
        : DRAW_COUNT_BY_MODE[rules.drawMode];
    return countFor(wanted, room);
}

/** The fewest cards a turn start draws: a configured hand may already be full, so zero. */
export function TurnDrawFloor(combat)
{
    return configuredCombat(combat)
        ? PROFILE_DRAW_FLOOR
        : LEGACY_DRAW_FLOOR;
}

export function TurnDrawCount(combat, opening = combat.turn === FIRST_TURN)
{
    if (configuredCombat(combat))
    {
        combat.handMax = profileHandSize(combat);
        return profileTurnDraw(combat, opening);
    }
    const rules = combat.handRules;
    if (!rules)
    {
        return combat.drawPerTurn ?? combat.player.drawPerTurn;
    }
    const drawContext = {
        handSize: combat.piles.hand.length,
        opening,
        replacements: combat.pendingDiscardDraw || 0,
        level: combat.characterLevel,
    };
    const draw = handDrawCount(
        rules,
        combat.attributes,
        drawContext,
    );
    combat.handMax = draw.capacity;
    combat.pendingDiscardDraw = 0;
    return draw.value;
}

export function EndTurnCardFate(combat, card)
{
    if (retainedByProposal(combat, card) || retainedForCombat(combat, card))
    {
        return CARD_FATE.keep;
    }
    if (configuredCombat(combat))
    {
        return configuredCardFate(combat, card);
    }
    const isExpansionRetain = combat.combatExpansionVersion === EXPANSION_VERSION_RETAINS
        && retainedForCombat(combat, card);
    if (isExpansionRetain)
    {
        return CARD_FATE.keep;
    }
    const definition = resolveCard(combat.registries, card);
    const fate = combat.registries.framework.endTurnFate(definition);
    return fate === CARD_FATE.discard && combat.handRules?.retain
        ? CARD_FATE.keep
        : fate;
}

export function DiscardChoicePlan(combat)
{
    if (configuredCombat(combat) || !combat.handRules)
    {
        return emptyDiscardPlan();
    }
    const cards = combat.piles.hand.filter(card =>
        EndTurnCardFate(combat, card) === CARD_FATE.keep
    );
    const capacity = scaledCards(
        handRow(combat.handRules, HAND_SIZE_ROW),
        combat.attributes,
        combat.characterLevel,
    );
    const minimum = combat.handRules.overflow === OVERFLOW_DISCARD
        ? Math.max(0, cards.length - capacity)
        : 0;
    const optional = combat.handRules.retain && combat.handRules.promptDiscard;
    // A kept hand that already fills capacity draws nothing next turn, so the
    // prompt offers a free discard of any number; the next draw refills the room.
    const handIsFull = cards.length > 0 && cards.length >= capacity;
    const maximum = discardMaximum(
        combat,
        cards,
        minimum,
        handIsFull,
    );
    return {
        cards,
        minimum,
        maximum,
        prompt: minimum > 0 || handIsFull || (optional && maximum > 0),
    };
}

export function ValidateDiscardChoice(combat, ids = [])
{
    const plan = DiscardChoicePlan(combat);
    const isValid = Array.isArray(ids)
        && hasOnlyEligibleIds(plan, ids)
        && ids.length <= plan.maximum
        && ids.length >= plan.minimum;
    if (!isValid)
    {
        throw new Error(`Select ${plan.minimum}–${plan.maximum} eligible cards to discard.`);
    }
    return ids;
}

export function ApplyDiscardChoice(combat, ids)
{
    let discarded = 0;
    for (const id of ids)
    {
        const index = combat.piles.hand.findIndex(handCard => handCard.instanceId === id);
        if (index < 0)
        {
            continue;
        }
        const card = combat.piles.hand[index];
        // Turn-end hooks and Ethereal remain authoritative.
        if (EndTurnCardFate(combat, card) !== CARD_FATE.keep)
        {
            continue;
        }
        combat.piles.hand.splice(index, 1);
        combat.piles.discard.push(card);
        emitCardDiscarded(
            combat,
            card,
            DISCARD_REASON.choice,
        );
        discarded++;
    }
    combat.pendingDiscardDraw = combat.handRules?.replaceDiscards
        ? discarded
        : 0;
}

// Lowercase names stay for existing importers until they move to the PascalCase names.
export const returnUnplayedCards = ReturnUnplayedCards;
export const turnDrawCount = TurnDrawCount;
export const turnDrawFloor = TurnDrawFloor;
export const capRetainedHand = CapRetainedHand;
export const endTurnCardFate = EndTurnCardFate;
export const discardChoicePlan = DiscardChoicePlan;
export const validateDiscardChoice = ValidateDiscardChoice;
export const applyDiscardChoice = ApplyDiscardChoice;
