// The facts the box and list views print that Studio has to work out: a card's charged SP and MP,
// a card's face words and a piece of gear's traits. Each is kept while the record and the history
// revision stay the same, so a redraw does not price or draw every card again.
import { HistoryRevision } from '../../history.js';
import { FaceTextFor } from '../../cardFaceBuild.js';
import { ShownCosts } from '../inspector/cardViewModel.js';
import { ItemBaseTraits, ItemTraitRows } from '../inspector/itemViewModel.js';

const KEY_SEPARATOR = '|';
const TRAIT_SEPARATOR = ', ';
const cache = new Map();

function factFor(fact, id, def, compute)
{
    const key = `${fact}${KEY_SEPARATOR}${id}`;
    const signature = `${HistoryRevision()}${KEY_SEPARATOR}${JSON.stringify(def)}`;
    const kept = cache.get(key);
    if (kept?.signature === signature)
    {
        return kept.value;
    }
    const value = compute(def);
    cache.set(key, {
        signature,
        value,
    });
    return value;
}

function traitTexts(item)
{
    const base = ItemBaseTraits(item).map(trait => trait.text);
    const added = ItemTraitRows(item).map(row => `${row.name} ${row.text}`);
    return [...base, ...added].join(TRAIT_SEPARATOR);
}

/** The SP and MP the game charges for the card: { stamina, mana }. */
export function CardCostsFact(def)
{
    return factFor('cost', def.id, def, ShownCosts);
}

/** The words the card's face prints for it. */
export function CardEffectFact(def)
{
    return factFor('effect', def.id, def, card => FaceTextFor(card));
}

/** The gear's base traits and added traits as one line. */
export function ItemEffectFact(item)
{
    return factFor('item', item.key, item, traitTexts);
}
