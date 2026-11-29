// The Stamina and Mana a card costs when a fight plays it, so Studio shows the price the game charges.
// The engine prices the card in a reference fight: the cost formula, the Mana policy and the hit floor.
import { createRunState } from '../../../src/model/state.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import { cardPlayCosts } from '../../../src/engine/combat.js';
import { isCostOptOut } from '../../../src/model/actionCosts.js';
import { studioRegistries, UNLOCK_META } from './studioCore.js';
import referenceFightConfig from './referenceFight.json' with { type: 'json' };

const PRICE_CARD_INSTANCE_PREFIX = 'studio-price-card-';
const X_COST = 'X';
// One reader per registries object, built on first use; edits reach it through the overrides.
const readersByRegistries = new WeakMap();
const pricedCards = { count: 0 };

/** The fight Studio prices cards in and opens its sandbox with (referenceFight.json). */
export const ReferenceFight = Object.freeze({
    defaultClassId: referenceFightConfig.defaultClassId,
    enemyId: referenceFightConfig.enemyId,
    seed: referenceFightConfig.seed,
});

function wholeCost(value)
{
    return Math.max(0, Number(value ?? 0) || 0);
}

function referenceCombat(registries, reference, classId)
{
    const run = createRunState({
        registries,
        classId,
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

function isFormulaPriced(definition)
{
    return !isCostOptOut(definition) && definition.staminaCost === undefined;
}

/**
 * The live copy Studio prices for an edited card. The Core projection stamps authored resource
 * costs on every card, so a formula-priced card keeps only the Mana its editor pinned.
 */
export function StudioLiveCard(projected, definition)
{
    if (!isFormulaPriced(definition))
    {
        return projected;
    }
    const { resourceCosts, ...formulaPricedCard } = projected;
    const pinnedMana = definition.resourceCosts?.mp;
    if (pinnedMana === undefined)
    {
        return formulaPricedCard;
    }
    return {
        ...formulaPricedCard,
        resourceCosts: { mp: pinnedMana },
    };
}

/** An SP edit: the engine charges an authored staminaCost over the cost formula. */
export function PinStudioStamina(definition, amount)
{
    definition.staminaCost = amount;
    definition.cost = amount;
}

/** An MP edit: the formula rewrites manaCost, so the engine is given the resource price it honours. */
export function PinStudioMana(definition, amount)
{
    definition.manaCost = amount;
    definition.resourceCosts = {
        ...definition.resourceCosts,
        mp: amount,
    };
}

/** True for an X card: it spends the whole pool, so it has no fixed price to show. */
export function IsXCostCard(definition)
{
    return definition?.cost === X_COST;
}

/**
 * Whole-number SP and MP fields for a Studio card. An X card keeps its X; a formula-priced card
 * gets no authored SP, as the engine charges a staminaCost over the formula.
 */
export function NormalizeStudioCosts(definition)
{
    definition.manaCost = wholeCost(definition.manaCost);
    if (isFormulaPriced(definition) || IsXCostCard(definition))
    {
        return;
    }
    definition.staminaCost = wholeCost(definition.staminaCost ?? definition.cost);
    definition.cost = definition.staminaCost;
}

/** The class whose fight prices the card: its own class when the game has it, else the default. */
export function ReferenceClassFor(definition, registries = studioRegistries, reference = ReferenceFight)
{
    const cardClass = definition?.class;
    return registries.classes.has(cardClass)
        ? cardClass
        : reference.defaultClassId;
}

/** A reader `(cardId) => { stamina, mana }` pricing each card in its class's reference fight. */
export function ChargedCostReader(registries = studioRegistries, reference = ReferenceFight)
{
    const combatsByClass = new Map();
    const combatFor = classId =>
    {
        if (!combatsByClass.has(classId))
        {
            combatsByClass.set(classId, referenceCombat(registries, reference, classId));
        }
        return combatsByClass.get(classId);
    };
    return cardId =>
    {
        const classId = ReferenceClassFor(registries.cards.get(cardId), registries, reference);
        return pricedInHand(combatFor(classId), cardId);
    };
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
