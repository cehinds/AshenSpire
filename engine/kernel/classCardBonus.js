// A class card is a class's special card held as a passive: it is never dealt, and its attribute
// effects apply for as long as the character has the class, the way a relic's do. A class row
// names its class card in the passive field; every other class keeps its special card in the deck.
import FIELDS from './classCard.json' with { type: 'json' };

/** True when the class row holds a class card as a passive. */
export function IsPassiveClassCard(classRow)
{
    return Boolean(classRow?.[FIELDS.passiveField]);
}

/** The class row an enemy that shares a class stands for, or undefined when it has none. */
export function EnemyClassCardRow(enemyRow)
{
    return enemyRow?.[FIELDS.enemyCardId]
        ? { [FIELDS.passiveField]: enemyRow[FIELDS.enemyCardId] }
        : undefined;
}

/** The class card id of a class row, or null. */
export function ClassCardId(classRow)
{
    return classRow?.[FIELDS.passiveField] ?? null;
}

/**
 * The attribute points a class card gives while its class is held.
 * @param {object | undefined} classRow The class row.
 * @param {(cardId: string) => object | undefined} cardOf Reads a card row by id.
 * @returns {Object<string, number>} Points by attribute id; empty when the class has none.
 */
export function ClassCardAttributeBonus(classRow, cardOf)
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
            bonus[effect[FIELDS.attribute]] = (bonus[effect[FIELDS.attribute]] ?? 0)
                + Number(effect[FIELDS.amount]);
        }
    }

    return bonus;
}
