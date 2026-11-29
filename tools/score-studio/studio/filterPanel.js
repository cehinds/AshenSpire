// The gallery filters from filterPanel.json: filter counts, resets, the Cards filters dialog
// and the rank badge toggle. Wire() adds the dialog's and the toggle's listeners.
import filterTable from './filterPanel.json' with { type: 'json' };
import {
    GallerySearchId,
    GalleryView,
    RenderCardsGrid,
} from './cardGallery.js';
import { FILTER_ALL } from './galleryView.js';
import { GalleryKind } from '../workingContext.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../studio.js';

const CHANGE_EVENT = 'change';
const CLICK_EVENT = 'click';
const CLOSE_EVENT = 'close';
const ARIA_EXPANDED = 'aria-expanded';
const EXPANDED_FALSE = 'false';
const cardFilters = filterTable.cardFilters;
const rankBadges = filterTable.rankBadges;

/** Each gallery's filter ids, from filterPanel.json. */
export const GalleryFilters = Object.freeze({
    [GalleryKind.Cards]: filterTable.galleries.cards,
    [GalleryKind.Items]: filterTable.galleries.items,
});

function filteredCount(selectIds)
{
    return selectIds.filter(id => document.getElementById(id).value !== FILTER_ALL).length;
}

function showCount(badgeId, count)
{
    const badge = document.getElementById(badgeId);
    badge.textContent = String(count);
    badge.classList.toggle(filterTable.hiddenClass, count === 0);
}

function setRankBadgesShown(shown)
{
    document.body.classList.toggle(rankBadges.hiddenBodyClass, !shown);
    document.getElementById(rankBadges.toggleId).checked = shown;
    WriteStoredJson(rankBadges.storageKey, shown);
}

function resetCardFilters()
{
    for (const id of GalleryFilters[GalleryKind.Cards].selectIds)
    {
        document.getElementById(id).value = FILTER_ALL;
    }
    UpdateFilterCount();
    RenderCardsGrid();
}

/** Counts the Cards filters not at All on the Filters button's badge. */
export function UpdateFilterCount()
{
    const cards = GalleryFilters[GalleryKind.Cards];
    showCount(cards.countBadgeId, filteredCount(cards.selectIds));
}

/** Counts the Items filters not at All, and a sort other than the default, on the badge. */
export function UpdateItemFilterCount()
{
    const items = GalleryFilters[GalleryKind.Items];
    const sortChanged = document.getElementById(items.sortId).value !== items.defaultSort;
    showCount(items.countBadgeId, filteredCount(items.selectIds) + Number(sortChanged));
}

/** Clears a gallery's search and filters; the caller re-renders the gallery. */
export function ResetGalleryFilters(kind)
{
    document.getElementById(GallerySearchId[kind]).value = '';
    for (const filterId of GalleryFilters[kind].selectIds)
    {
        document.getElementById(filterId).value = FILTER_ALL;
    }
    GalleryView[kind].updateFilterCount();
}

/** Opens or closes the Cards filters dialog and keeps its button's aria-expanded in step. */
export function SetFiltersOpen(open)
{
    const dialog = document.getElementById(cardFilters.dialogId);
    if (open && !dialog.open)
    {
        dialog.showModal();
    }
    else if (!open && dialog.open)
    {
        dialog.close();
    }
    document.getElementById(cardFilters.buttonId).setAttribute(ARIA_EXPANDED, String(open));
}

/** The rank badge toggle, then the Cards filters dialog, its button and Reset. */
export function Wire()
{
    setRankBadgesShown(ReadStoredJson(rankBadges.storageKey, true) !== false);
    const rankBadgeToggle = document.getElementById(rankBadges.toggleId);
    rankBadgeToggle.addEventListener(CHANGE_EVENT, event =>
    {
        setRankBadgesShown(event.target.checked);
    });
    SetFiltersOpen(false);
    const filtersButton = document.getElementById(cardFilters.buttonId);
    document.getElementById(cardFilters.dialogId).addEventListener(CLOSE_EVENT, () =>
    {
        filtersButton.setAttribute(ARIA_EXPANDED, EXPANDED_FALSE);
    });
    filtersButton.addEventListener(CLICK_EVENT, () =>
    {
        SetFiltersOpen(true);
    });
    document.getElementById(cardFilters.resetId).addEventListener(CLICK_EVENT, resetCardFilters);
}
