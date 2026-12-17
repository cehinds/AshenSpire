// Joins row B's filter state to the gallery grid: the grid's rows are what the filter counts,
// and the filter's search, choices and display decide what the grid draws.
import rowB from '../config/rowBConfig.js';
import {
    ApplyFilter,
    DisplayOf,
    GalleryFilterState,
    SetEntriesSource,
    SubscribeGalleryFilter,
    ViewKey,
} from './galleryFilterState.js';
import { ConfigureGallery, PreviewFilteredEntry } from './galleryGrid.js';
import { RequestGalleryRedraw } from './galleryRedraw.js';
import { GalleryEntries } from './galleryStudioSource.js';

const CUSTOM_SORT = rowB.filter.defaultSort;

// The combined set in Custom order lists the types in the Filter's order, as the mockup does.
function orderedByType(rows, filter)
{
    const rank = row => filter.order.indexOf(row.kind);
    return [...rows].sort((first, second) => rank(first) - rank(second));
}

function filteredRows(rows, kind)
{
    const { filter, query, grouped, combinedByType } = GalleryFilterState();
    const passing = ApplyFilter(filter, rows, query);
    const isCombined = kind === null && !grouped;
    return isCombined && combinedByType && filter.sort === CUSTOM_SORT
        ? orderedByType(passing, filter)
        : passing;
}

/** Makes the grid draw through row B's filter and redraw when row B changes. Call before row B. */
export function LinkGalleryFilter()
{
    SetEntriesSource(GalleryEntries);
    ConfigureGallery({
        queryOf: () => GalleryFilterState().query,
        filterRows: filteredRows,
        displayOf: () => DisplayOf(ViewKey()),
        isShown: kind => GalleryFilterState().filter.shown.has(kind),
    });
    return SubscribeGalleryFilter(() =>
    {
        PreviewFilteredEntry(null);
        RequestGalleryRedraw();
    });
}
