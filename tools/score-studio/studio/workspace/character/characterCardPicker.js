// The Add Card picker rows: enough on each row to tell two cards of one name apart.
import words from './characterCardPicker.json' with { type: 'json' };

function keyValue(card)
{
    const effect = (card.effects ?? []).find((entry) => entry[words.amountKey] !== undefined);
    if (!effect)
    {
        return null;
    }
    const unit = words.opWords[effect[words.opKey]] ?? effect[words.opKey];

    return [effect[words.amountKey], unit].join(words.valueJoiner);
}

/**
 * The picker item of a card.
 * @param {object} card The card row.
 * @returns {object} id, label, badge and the hover title.
 */
export function CardPickerItem(card)
{
    return {
        id: card.id,
        label: [card.name || card.id, card.class].filter(Boolean).join(words.joiner),
        badge: [keyValue(card), card.type].filter(Boolean).join(words.joiner),
        detailTitle: card.id,
    };
}
