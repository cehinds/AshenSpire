// The facts the box and list views print that Studio has to work out: a card's charged SP and MP,
// a card's face words and a piece of gear's traits. Each is kept per record while the record and
// the history revision stay the same (galleryFactCache.js), so a redraw does not price or draw
// every card again.
import { HistoryRevision } from '../../history.js';
import { FaceTextFor } from '../../cardFaceBuild.js';
import { ShownCosts } from '../inspector/cardViewModel.js';
import { ItemBaseTraits, ItemTraitRows } from '../inspector/itemViewModel.js';
import { CachedFact } from './galleryFactCache.js';

const TRAIT_SEPARATOR = ', ';

function traitTexts(item)
{
    const base = ItemBaseTraits(item).map(trait => trait.text);
    const added = ItemTraitRows(item).map(row => `${row.name} ${row.text}`);
    return [...base, ...added].join(TRAIT_SEPARATOR);
}

/** The SP and MP the game charges for the card: { stamina, mana }. */
export const CardCostsFact = CachedFact(ShownCosts, HistoryRevision);

/** The words the card's face prints for it. */
export const CardEffectFact = CachedFact(card => FaceTextFor(card), HistoryRevision);

/** The gear's base traits and added traits as one line. */
export const ItemEffectFact = CachedFact(traitTexts, HistoryRevision);
