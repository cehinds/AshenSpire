// The SP and MP a fight charges for a card, so Studio shows and edits the price the game plays.
// The engine prices each card in a reference fight of its class (chargedCosts.json).
import { createRunState } from '../../../src/model/state.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import { cardPlayCosts } from '../../../src/engine/combat.js';
import { isCostOptOut } from '../../../src/model/actionCosts.js';
import { studioRegistries, UNLOCK_META } from './studioCore.js';
import pricingConfig from './chargedCosts.json' with { type: 'json' };

const PRICE_CARD_INSTANCE_PREFIX = 'studio-price-card-';
// One reader per registries object, built on first use; edits reach it through the overrides.
const readersByRegistries = new WeakMap();
const pricedCards = { count: 0 };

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

// Each price uses a new hand instance, so an edited card is never read from a cached instance.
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

// A card with no authored SP and no cost opt-out is priced by the cost formula.
function isFormulaPriced(definition)
{
    return !isCostOptOut(definition) && definition.staminaCost === undefined;
}

function withPinnedMana(card, pinnedMana)
{
    if (pinnedMana === undefined)
    {
        return card;
    }
    return {
        ...card,
        resourceCosts: {
            mp: pinnedMana,
        },
    };
}

/** The fight Studio prices cards in and opens its sandbox with. */
export const ReferenceFight = Object.freeze({
    defaultClassId: pricingConfig.referenceFight.defaultClassId,
    enemyId: pricingConfig.referenceFight.enemyId,
    seed: pricingConfig.referenceFight.seed,
});

/** True for an X card: it spends the whole pool, so it has no fixed price to show. */
export function IsXCostCard(definition)
{
    return definition?.cost === pricingConfig.xCost;
}

/**
 * The live copy Studio prices for an edited card.
 * A formula-priced card drops the projection's stamped costs and keeps only a pinned MP.
 */
export function StudioLiveCard(projected, definition)
{
    if (!isFormulaPriced(definition))
    {
        return projected;
    }
    const { resourceCosts, ...formulaPricedCard } = projected;
    return withPinnedMana(formulaPricedCard, definition.resourceCosts?.mp);
}

/** An SP edit: the engine charges an authored staminaCost over the cost formula. */
export function PinStudioStamina(definition, amount)
{
    definition.staminaCost = amount;
    definition.cost = amount;
}

/** An MP edit: the formula rewrites manaCost, so it also sets the Mana price the engine reads. */
export function PinStudioMana(definition, amount)
{
    definition.manaCost = amount;
    definition.resourceCosts = {
        ...definition.resourceCosts,
        mp: amount,
    };
}

/**
 * Whole-number SP and MP fields for a Studio card; an X card keeps its X.
 * A formula-priced card gets no authored SP, since the engine would charge it over the formula.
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
export function ReferenceClassFor(
    definition,
    registries = studioRegistries,
    reference = ReferenceFight,
)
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
