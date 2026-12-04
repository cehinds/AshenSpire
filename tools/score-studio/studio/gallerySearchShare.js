// The All view has one search box; the Items search follows it, and the Items grid is drawn
// again so it never keeps tiles for an older query. No imports, so it runs in tests.

/** Copies the query into the Items search when Cards shows All; redraws Items if it changed. */
export function ShareSearchWithItems({ showsAll, itemSearch, query, renderItems })
{
    if (!showsAll || !itemSearch || itemSearch.value === query)
    {
        return;
    }
    itemSearch.value = query;
    renderItems();
}
