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

/** Return only ordinary unplayed cards; played/forced discards stay discarded. */
export function ReturnUnplayedCards(combat, cards)
{
    if (configuredCombat(combat) && refreshProfileRound(combat, cards))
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
        combat.emit('cardDiscarded', {
            cardInstanceId: card.instanceId,
            cardId: card.cardId,
            reason: 'turnEnd',
        });
    }
}

// The turn-end refresh (shuffleHand). When the draw pile holds fewer cards than
// the next turn will draw, the discard joins the returned cards in a shuffle so
// a held hand cannot starve the discard of its reshuffle. The cards already in
// the draw pile stay on top, unshuffled, so the next turn draws them first and
// only then the reshuffled rest (owner, 2026-10-31).
function refreshHandIntoDraw(combat, cards)
{
    const next = handDrawCount(
        combat.handRules,
        combat.attributes,
        {
            handSize: combat.piles.hand.length,
            replacements: combat.pendingDiscardDraw || 0,
            level: combat.characterLevel,
        },
    ).value;
    const joins = combat.handRules.reshuffle !== false && combat.piles.discard.length > 0
        && combat.piles.draw.length < next;
    if (!cards.length && !joins)
    {
        return;
    }
    const moved = joins
        ? [...cards, ...combat.piles.discard]
        : cards;
    if (joins)
    {
        combat.piles.discard.length = 0;
    }
    // The explicit Play in deck order mode keeps its no-randomness contract.
    const incoming = combat.orderedDraw
        ? orderedReturn(moved, combat.orderedDraw.order)
        : moved;
    if (joins)
    {
        const onTop = combat.piles.draw;
        combat.piles.draw = [
            ...onTop,
            ...(combat.orderedDraw
                ? incoming
                : combat.rng.shuffle('shuffle', incoming)),
        ];
    }
    else
    {
        combat.piles.draw.push(...incoming);
        if (!combat.orderedDraw)
        {
            combat.piles.draw = combat.rng.shuffle('shuffle', combat.piles.draw);
        }
    }
    combat.emit('deckShuffled', {
        size: combat.piles.draw.length,
        reason: 'handRefresh',
        cardInstanceIds: moved.map(card => card.instanceId),
        ...(combat.orderedDraw
            ? { ordered: true }
            : {}),
        ...(joins
            ? { reshuffledDiscard: true }
            : {}),
    });
}

export function TurnDrawCount(combat, opening = combat.turn === 1)
{
    if (configuredCombat(combat))
    {
        combat.handMax = profileHandSize(combat);
        return combat.handMax;
    }
    const rules = combat.handRules;
    if (!rules)
    {
        return combat.drawPerTurn ?? combat.player.drawPerTurn;
    }
    const draw = handDrawCount(
        rules,
        combat.attributes,
        {
            handSize: combat.piles.hand.length,
            opening,
            replacements: combat.pendingDiscardDraw || 0,
            level: combat.characterLevel,
        },
    );
    combat.handMax = draw.capacity;
    combat.pendingDiscardDraw = 0;
    return draw.value;
}

export function EndTurnCardFate(combat, card)
{
    if (
        card.proposalChanges?.retain
            && (card.proposalChanges.retainUntilTurn ?? combat.turn) >= combat.turn
        || combat.player.combatRetainedCards?.includes(card.instanceId)
    )
    {
        return 'keep';
    }
    if (configuredCombat(combat))
    {
        const definition = projectGameCard(combat, card) || resolveCard(combat.registries, card);
        const keywords = definition.keywords || [];
        if (keywords.includes('ethereal'))
        {
            return 'exhaust';
        }
        // A Retain card (keyword, from the card or an upgrade) stays in hand at end of turn in Core too (W25 upgrades, step 1).
        return keywords.includes('retain')
            ? 'keep'
            : 'discard';
    }
    if (
        combat.combatExpansionVersion === 2
        && combat.player.combatRetainedCards?.includes(card.instanceId)
    )
    {
        return 'keep';
    }
    const definition = resolveCard(combat.registries, card);
    const fate = combat.registries.framework.endTurnFate(definition);
    return fate === 'discard' && combat.handRules?.retain
        ? 'keep'
        : fate;
}

export function DiscardChoicePlan(combat)
{
    if (configuredCombat(combat))
    {
        return {
            cards: [],
            minimum: 0,
            maximum: 0,
            prompt: false,
        };
    }
    if (!combat.handRules)
    {
        return {
            cards: [],
            minimum: 0,
            maximum: 0,
            prompt: false,
        };
    }
    const cards = combat.piles.hand.filter(card => EndTurnCardFate(combat, card) === 'keep');
    const capacity = scaledCards(
        handRow(combat.handRules, 'handSize'),
        combat.attributes,
        combat.characterLevel,
    );
    const minimum = combat.handRules.overflow === 'discard'
        ? Math.max(0, cards.length - capacity)
        : 0;
    const optional = combat.handRules.retain && combat.handRules.promptDiscard;
    // A kept hand that already fills capacity draws nothing next turn, so the
    // prompt offers a free discard of any number; the next draw refills the room.
    const full = cards.length > 0 && cards.length >= capacity;
    const maximum = full
        ? cards.length
        : Math.min(
            cards.length,
            Math.max(
                minimum,
                optional
                    ? combat.handRules.discardLimit
                    : 0,
            ),
        );
    return {
        cards,
        minimum,
        maximum,
        prompt: minimum > 0 || full || (optional && maximum > 0),
    };
}

export function ValidateDiscardChoice(combat, ids = [])
{
    const plan = DiscardChoicePlan(combat);
    if (
        !Array.isArray(ids) || new Set(ids).size !== ids.length
        || ids.some(id => !plan.cards.some(handCard => handCard.instanceId === id))
        || ids.length > plan.maximum
        || ids.length < plan.minimum
    )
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
        if (EndTurnCardFate(combat, card) !== 'keep')
        {
            continue;
        }
        combat.piles.hand.splice(index, 1);
        combat.piles.discard.push(card);
        combat.emit('cardDiscarded', {
            cardInstanceId: card.instanceId,
            cardId: card.cardId,
            reason: 'choice',
        });
        discarded++;
    }
    combat.pendingDiscardDraw = combat.handRules?.replaceDiscards
        ? discarded
        : 0;
}

// Lowercase names stay for existing importers until they move to the PascalCase names.
export const returnUnplayedCards = ReturnUnplayedCards;
export const turnDrawCount = TurnDrawCount;
export const endTurnCardFate = EndTurnCardFate;
export const discardChoicePlan = DiscardChoicePlan;
export const validateDiscardChoice = ValidateDiscardChoice;
export const applyDiscardChoice = ApplyDiscardChoice;
