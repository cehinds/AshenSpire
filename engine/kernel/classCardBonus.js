// A class card is a class's special card held as a passive: it is never dealt, and its attribute
// effects apply for as long as the character has the class, the way a relic's do. A class row
// names its class card in the passive field; every other class keeps its special card in the deck.
import FIELDS from './classCard.json' with { type: 'json' };
import { CardCategoryFlags } from './cardCategory.js';

const NO_AMOUNT = 0;

/**
 * True when the class row holds a class card as a passive.
 * @param {object | undefined} classRow The class row.
 * @returns {boolean} True when the class card is a passive.
 */
export function IsPassiveClassCard(classRow)
{
    return Boolean(classRow?.[FIELDS.passiveField]);
}

/**
 * The class row an enemy that shares a class stands for, or undefined when it has none.
 * @param {object | undefined} enemyRow The enemy row.
 * @returns {object | undefined} The stand-in class row.
 */
export function EnemyClassCardRow(enemyRow)
{
    return enemyRow?.[FIELDS.enemyCardId]
        ? { [FIELDS.passiveField]: enemyRow[FIELDS.enemyCardId] }
        : undefined;
}

/**
 * The class card id of a class row, or null.
 * @param {object | undefined} classRow The class row.
 * @returns {string | null} The class card id, or null.
 */
export function ClassCardId(classRow)
{
    return classRow?.[FIELDS.passiveField] ?? null;
}

function addPoints(
    bonus,
    attribute,
    amount,
)
{
    bonus[attribute] = (bonus[attribute] ?? NO_AMOUNT) + Number(amount);
}

function isAttributeModifier(effect)
{
    return effect.op === FIELDS.modifierOp
        && effect[FIELDS.modifiesField] === FIELDS.modifiesAttribute;
}

function isHeldWithClass(card, cardTypes)
{
    if (!cardTypes)
    {
        return true;
    }
    const flags = CardCategoryFlags(cardTypes, card);

    return flags[FIELDS.activeWhileFlag] === FIELDS.activeWhileClassHeld;
}

function passiveModifierEffects(card)
{
    return (card?.[FIELDS.triggers] ?? [])
        .filter((trigger) => trigger.on === FIELDS.passiveEvent && !trigger[FIELDS.condition])
        .flatMap((trigger) => trigger[FIELDS.triggerEffects] ?? []);
}

/**
 * The attribute points a class card gives while its class is held.
 * @param {object | undefined} classRow The class row.
 * @param {(cardId: string) => object | undefined} cardOf Reads a card row by id.
 * @param {object} [cardTypes] The card types registry; when given, only a card whose category
 *   is active while its class is held counts its passive triggers.
 * @returns {Object<string, number>} Points by attribute id; empty when the class has none.
 */
export function ClassCardAttributeBonus(
    classRow,
    cardOf,
    cardTypes,
)
{
    if (!IsPassiveClassCard(classRow))
    {
        return {};
    }
    const card = cardOf(ClassCardId(classRow));
    const bonus = {};
    for (const effect of card?.[FIELDS.effects] ?? [])
    {
        if (effect.op === FIELDS.op)
        {
            addPoints(
                bonus,
                effect[FIELDS.attribute],
                effect[FIELDS.amount],
            );
        }
    }
    if (!isHeldWithClass(card, cardTypes))
    {
        return bonus;
    }
    for (const effect of passiveModifierEffects(card).filter(isAttributeModifier))
    {
        addPoints(
            bonus,
            effect[FIELDS.attribute],
            effect[FIELDS.amount],
        );
    }

    return bonus;
}
