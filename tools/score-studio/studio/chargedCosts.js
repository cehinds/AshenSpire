// The SP and MP a fight charges for a card, so Studio shows and edits the price the game plays.
// The engine prices each card in a reference fight of its class (chargedCosts.json).
import { createRunState } from '../../../src/model/state.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import { cardPlayCosts } from '../../../src/engine/combat.js';
import { isCostOptOut } from '../../../src/model/actionCosts.js';
import {
    ChargedStaminaField,
    StaminaCostOf,
    WriteStaminaCost,
} from '../../../src/model/chargedCost.js';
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
    return !isCostOptOut(definition) && definition[ChargedStaminaField()] === undefined;
}

function pinCosts(definition, costs)
{
    Object.assign(definition, pricingConfig.pin.fields);
    WriteStaminaCost(definition, costs.stamina);
    definition.manaCost = costs.mana;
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

/** The live copy Studio prices: a formula-priced card drops the projection's stamped costs. */
export function StudioLiveCard(projected, definition)
{
    if (!isFormulaPriced(definition))
    {
        return projected;
    }
    const { resourceCosts, ...formulaPricedCard } = projected;
    return formulaPricedCard;
}

/** The id of the card editor element that names how the card is priced. */
export const CostRuleOutputId = pricingConfig.costRuleText.outputId;

/** The Studio text key naming how the card is priced: by the formula, or at a set price. */
export function CostRuleTextKey(definition)
{
    return isFormulaPriced(definition)
        ? pricingConfig.costRuleText.formula
        : pricingConfig.costRuleText.set;
}

/**
 * An SP edit pins the card at the typed SP and its shown MP.
 * An X card keeps its old edit: the SP is written over the X.
 */
export function PinStudioStamina(definition, amount, shown)
{
    if (IsXCostCard(definition))
    {
        WriteStaminaCost(definition, amount);
        return;
    }
    pinCosts(definition, {
        stamina: amount,
        mana: shown.mana,
    });
}

/** An MP edit pins the card at its shown SP and the typed MP; an X card keeps its X SP. */
export function PinStudioMana(definition, amount, shown)
{
    if (IsXCostCard(definition))
    {
        Object.assign(definition, pricingConfig.pin.fields);
        definition.manaCost = amount;
        return;
    }
    pinCosts(definition, {
        stamina: shown.stamina,
        mana: amount,
    });
}

/** Undoes a pin: the pin's fields and the prices go back to the shipped card's, absent ones removed. */
export function UnpinStudioCosts(definition, shipped)
{
    const restoredFields = [
        ...Object.keys(pricingConfig.pin.fields),
        ...pricingConfig.pin.priceFields,
    ];
    for (const field of restoredFields)
    {
        if (shipped[field] === undefined)
        {
            delete definition[field];
            continue;
        }
        definition[field] = structuredClone(shipped[field]);
    }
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
    WriteStaminaCost(definition, wholeCost(StaminaCostOf(definition)));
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
