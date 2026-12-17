// The Cards gallery's filters: reading the controls and which cards pass.
// Split from cardGallery.js with no change in behaviour.
import {
    COLORLESS_CLASS,
} from './cardGallery.js';
import {
    FILTER_ALL,
} from './galleryView.js';
import {
    state,
} from './studioState.js';
import { GalleryKind } from '../workingContext.js';
import { GallerySearchId } from './cardGallery.js';
import { MatchesToolbar, ToolbarViewFor } from './galleryToolbarModel.js';
import { ScoreCardEntry } from './cardModel.js';
import { filterMembership } from '../deckCatalog.js';
import filterConfig from './cardGalleryFilters.json' with { type: 'json' };

export const CardFilterId = Object.freeze(filterConfig.filterIds);
const SHIFTED_FILTER = filterConfig.shiftedFilter;
const DECK_MEMBERSHIP_CARDS = filterConfig.deckMembership;
const SPACE = filterConfig.space;


function filterValue(id)
{
    return document.getElementById(id).value;
}

export function readCardFilters()
{
    return {
        query: document.getElementById(GallerySearchId[GalleryKind.Cards]).value.trim()
            .toLowerCase(),
        type: filterValue(CardFilterId.type),
        cardClass: filterValue(CardFilterId.class),
        rank: filterValue(CardFilterId.rank),
        shift: filterValue(CardFilterId.shift),
        deck: document.getElementById(CardFilterId.deck)?.value || FILTER_ALL,
    };
}

function cardSearchText(card)
{
    const tags = (card.tags || []).join(SPACE);
    const keywords = (card.keywords || []).join(SPACE);
    return [
        card.name,
        card.id,
        card.type,
        tags,
        keywords,
    ].join(SPACE).toLowerCase();
}

function cardPassesFilters(
    card,
    filters,
    deckSet,
)
{
    const sc = ScoreCardEntry(card);
    if (deckSet && !deckSet.has(card.id))
    {
        return false;
    }
    const toolbarRow = {
        classId: card.class,
        kind: card.type,
    };
    if (!MatchesToolbar(ToolbarViewFor(GalleryKind.Cards), toolbarRow))
    {
        return false;
    }
    if (filters.type !== FILTER_ALL && card.type !== filters.type)
    {
        return false;
    }
    if (filters.cardClass !== FILTER_ALL && (card.class || COLORLESS_CLASS) !== filters.cardClass)
    {
        return false;
    }
    if (filters.rank !== FILTER_ALL && String(sc.rank) !== filters.rank)
    {
        return false;
    }
    if (filters.shift === SHIFTED_FILTER && sc.rank === state.baselineRanks[card.id])
    {
        return false;
    }
    return !filters.query || cardSearchText(card).includes(filters.query);
}

export function GetFilteredCards()
{
    const filters = readCardFilters();
    const deckSet = filterMembership(
        state,
        filters.deck,
        DECK_MEMBERSHIP_CARDS,
    );
    return state.cards.filter(card =>
        cardPassesFilters(
            card,
            filters,
            deckSet,
        )
    );
}
