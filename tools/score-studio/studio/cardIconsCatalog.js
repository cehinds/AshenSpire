// The tags the game's cards put on their rails, and the icon each one shows without a config
// assignment: what the Card icons view lists to edit.
import { registries } from './studioCore.js';
import {
    playingCardDefinition,
    playingCardModel,
} from '../../../src/model/playingCard.js';
import { cardSideTags } from '../../../src/ui/components/cardTagSymbols.js';
import { iconIdFor } from '../../../src/ui/components/cardIconGlyphs.js';

let cachedTags = null;

function railTagsOf(cardId)
{
    try
    {
        const definition = playingCardDefinition(registries, { cardId });
        const model = playingCardModel(registries, { cardId });
        return cardSideTags(model, definition, registries);
    }
    catch
    {
        return [];
    }
}

/** Every distinct rail tag the game's cards carry, as { id, label }, in first-seen order. */
export function RailTagCatalog()
{
    if (cachedTags)
    {
        return cachedTags;
    }
    const byId = new Map();
    for (const cardId of registries.cards.ids())
    {
        for (const tag of railTagsOf(cardId))
        {
            byId.set(tag.id, {
                id: tag.id,
                label: tag.label,
            });
        }
    }
    cachedTags = [...byId.values()];
    return cachedTags;
}

/** The catalog's tags grouped by the icon they show with no assignment: icon id to tag list. */
export function TagsByBuiltInIcon()
{
    const byIcon = new Map();
    for (const tag of RailTagCatalog())
    {
        const iconId = iconIdFor(tag);
        byIcon.set(iconId, [...(byIcon.get(iconId) || []), tag]);
    }
    return byIcon;
}
