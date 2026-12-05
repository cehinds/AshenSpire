// Row B's Group and the Filter's types applied to the well, the mockup's renderGrid: separate
// sections, or one combined set before them while they hide; a type the Filter hides hides its
// section. Hidden sections stay drawn, so ticking a type brings its section back in place.
import gallery from '../config/gallery.json' with { type: 'json' };
import render from '../config/panelsRender.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { KindOfSection } from '../panels/panelsShared.js';
import { GalleryFilterState } from './galleryFilterState.js';
import { FillTiles } from './galleryGrid.js';

const { selectors, tags, layout } = gallery;
// A section that is a center tab group's active tab hides with its group's frame and tabs.
const TAB_GROUP_SELECTOR = `.${render.classes.tabGroupNode}`;

function shownKinds()
{
    const { filter } = GalleryFilterState();
    return filter.order.filter(kind => filter.shown.has(kind));
}

function wellSections(grid)
{
    return [...grid.querySelectorAll(selectors.sectionNode)]
        .map(node => ({
            node,
            kind: KindOfSection(node.dataset[render.dataKeys.node]),
        }))
        .filter(section => section.kind in gallery.kinds);
}

function combinedHolder(grid)
{
    const found = grid.querySelector(layout.combinedSelector);
    if (found)
    {
        return found;
    }
    const holder = El(tags.div, layout.combinedClass);
    holder.append(El(tags.div, layout.tilesClass));
    grid.prepend(holder);
    return holder;
}

function fillCombined(grid, sections)
{
    const inWell = new Set(sections.map(section => section.kind));
    const kindList = shownKinds().filter(kind => inWell.has(kind));
    const holder = combinedHolder(grid);
    holder.hidden = kindList.length === 0;
    if (!holder.hidden)
    {
        FillTiles(holder.querySelector(selectors.tiles), kindList, null);
    }
}

/** Shows the well's gallery as separate sections or one combined set, as row B is set. */
export function ApplyGalleryLayout(grid = document.getElementById(render.ids.grid))
{
    if (!grid)
    {
        return;
    }
    const { grouped } = GalleryFilterState();
    const shown = new Set(shownKinds());
    const sections = wellSections(grid);
    sections.forEach(({ node, kind }) =>
    {
        const frame = node.closest(TAB_GROUP_SELECTOR) ?? node;
        frame.hidden = !grouped || !shown.has(kind);
    });
    if (grouped)
    {
        grid.querySelector(layout.combinedSelector)?.remove();
        return;
    }
    fillCombined(grid, sections);
}
