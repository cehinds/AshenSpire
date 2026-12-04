// The All view shares its toolbar state with the Items gallery, so a change made on All must
// reach both galleries. One place says which galleries a shared change touches. Pure.
import { GalleryKind } from '../workingContext.js';

function affected({ showsAll, ownGallery })
{
    return showsAll
        ? [
            GalleryKind.Cards,
            GalleryKind.Items,
        ]
        : [ownGallery];
}

/** The galleries whose grids redraw after a shared search, class, sort or filter change. */
export function GalleriesToRedraw(scope)
{
    return affected(scope);
}

/** The galleries whose own search and filter controls Clear all filters resets. */
export function GalleriesToReset(scope)
{
    return affected(scope);
}
