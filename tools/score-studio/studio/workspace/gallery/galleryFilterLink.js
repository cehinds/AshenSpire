// Joins row B's filter state to the gallery grid: the grid's rows are what the filter counts,
// and the filter's search, choices and display decide what the grid draws.
import {
    ApplyFilter,
    DisplayOf,
    GalleryFilterState,
    SetEntriesSource,
    SubscribeGalleryFilter,
    ViewKey,
} from './galleryFilterState.js';
import { ConfigureGallery } from './galleryGrid.js';
import { RequestGalleryRedraw } from './galleryRedraw.js';
import { GalleryEntries } from './galleryStudioSource.js';

function filteredRows(rows)
{
    const { filter, query } = GalleryFilterState();
    return ApplyFilter(filter, rows, query);
}

/** Makes the grid draw through row B's filter and redraw when row B changes. Call before row B. */
export function LinkGalleryFilter()
{
    SetEntriesSource(GalleryEntries);
    ConfigureGallery({
        queryOf: () => GalleryFilterState().query,
        filterRows: filteredRows,
        displayOf: () => DisplayOf(ViewKey()),
    });
    return SubscribeGalleryFilter(RequestGalleryRedraw);
}
