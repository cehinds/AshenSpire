// A class card is a class's special card held as a passive: it is never dealt, and its attribute
// effects apply for as long as the character has the class, the way a relic's do. A class opts in
// with the passive flag on its row; every other class keeps its special card in the deck.
const FIELDS = Object.freeze({
    passiveFlag: 'specialCardPassive',
    enemyCardId: 'classCardId',
    cardIds: ['specialCardId', 'startingSignatureCard'],
    effects: 'effects',
    op: 'changeAttribute',
    attribute: 'attribute',
    amount: 'amount',
});

/** True when the class row holds its special card as a passive. */
export function IsPassiveClassCard(classRow)
{
    return classRow?.[FIELDS.passiveFlag] === true;
}

/** The class row an enemy that shares a class stands for, or undefined when it has none. */
export function EnemyClassCardRow(enemyRow)
{
    return enemyRow?.[FIELDS.enemyCardId]
        ? {
            [FIELDS.passiveFlag]: true,
            [FIELDS.cardIds[0]]: enemyRow[FIELDS.enemyCardId],
        }
        : undefined;
}

/** The special card id of a class row, whichever field the row carries it in. */
export function ClassCardId(classRow)
{
    const field = FIELDS.cardIds.find((name) => classRow?.[name]);

    return field ? classRow[field] : null;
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
