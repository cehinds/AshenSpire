// The Stamina and Mana a card costs when a fight plays it, so Studio shows the price the game charges.
// The engine prices the card in a reference fight: the cost formula, the Mana policy and the hit floor.
import { createRunState } from '../../../src/model/state.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import { cardPlayCosts } from '../../../src/engine/combat.js';
import { isCostOptOut } from '../../../src/model/actionCosts.js';
import { studioRegistries, UNLOCK_META } from './studioCore.js';

const PRICE_CARD_INSTANCE_PREFIX = 'studio-price-card-';
const X_COST = 'X';
// One reader per registries object, built on first use; edits reach it through the overrides.
const readersByRegistries = new WeakMap();
const pricedCards = { count: 0 };

/** The fight Studio prices cards in: the sandbox's default class, enemy and seed. */
export const ReferenceFight = Object.freeze({
    classId: 'reaver',
    enemyId: 'wanderingSoldier',
    seed: 42,
});

function wholeCost(value)
{
    return Math.max(0, Number(value ?? 0) || 0);
}

function referenceCombat(registries, reference)
{
    const run = createRunState({
        registries,
        classId: reference.classId,
        seed: reference.seed,
        profileMeta: UNLOCK_META,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(reference.seed),
        enemyIds: [reference.enemyId],
    });
}

function pricedInHand(combat, cardId)
{
    const hand = combat.piles.hand;
    pricedCards.count += 1;
    const instanceId = `${PRICE_CARD_INSTANCE_PREFIX}${pricedCards.count}`;
    hand.push({
        cardId,
        instanceId,
    });
    try
    {
        return cardPlayCosts(combat, instanceId);
    }
    finally
    {
        hand.pop();
    }
}

function sharedReader(registries)
{
    if (!readersByRegistries.has(registries))
    {
        readersByRegistries.set(registries, ChargedCostReader(registries));
    }
    return readersByRegistries.get(registries);
}

/** True for an X card: it spends the whole pool, so it has no fixed price to show. */
export function IsXCostCard(definition)
{
    return definition?.cost === X_COST;
}

/**
 * Whole-number SP and MP fields for a Studio card. A formula-priced card gets no authored SP:
 * the engine charges a staminaCost over the formula, so adding one would change its price.
 */
export function NormalizeStudioCosts(definition)
{
    definition.manaCost = wholeCost(definition.manaCost);
    const formulaPriced = !isCostOptOut(definition) && definition.staminaCost === undefined;
    if (formulaPriced)
    {
        return;
    }
    definition.staminaCost = wholeCost(definition.staminaCost ?? definition.cost);
    definition.cost = definition.staminaCost;
}

/** A reader `(cardId) => { stamina, mana }` that prices every card in one reference fight. */
export function ChargedCostReader(registries = studioRegistries, reference = ReferenceFight)
{
    const combat = referenceCombat(registries, reference);
    return cardId => pricedInHand(combat, cardId);
}

/** The { stamina, mana } a fight charges for the card, or null when the engine cannot price it. */
export function ChargedCardCosts(cardId, registries = studioRegistries)
{
    try
    {
        return sharedReader(registries)(cardId);
    }
    catch
    {
        return null;
    }
}
