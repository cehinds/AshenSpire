// Row B's Group and the Filter's types applied to the well, the mockup's renderGrid: separate
// sections, or one combined set before them while they hide; a type the Filter hides hides its
// section. Hidden sections stay drawn, so ticking a type brings its section back in place.
import gallery from '../config/galleryConfig.js';
import render from '../config/panelsRender.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { LeavesOf } from '../panels/panelsQueries.js';
import { KindOfSection } from '../panels/panelsShared.js';
import { GetPanels } from '../panels/panelsStore.js';
import { GalleryFilterState } from './galleryFilterState.js';
import { FillTiles } from './galleryGrid.js';
import { DomTag } from '../../kit/dom.js';

const { selectors, layout } = gallery;
// A center tab group whose tabs are all hidden sections hides its frame and tabs too.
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
    const holder = El(DomTag.Div, layout.combinedClass);
    holder.append(El(DomTag.Div, layout.tilesClass));
    grid.prepend(holder);
    return holder;
}

// Every section kind in the center dock, the inactive tabs of a tab group included.
function kindsInWell()
{
    const panels = GetPanels();
    const leaves = panels.zones.center.flatMap(id => LeavesOf(panels, id));
    return new Set(leaves.map(KindOfSection).filter(kind => kind in gallery.kinds));
}

function fillCombined(grid)
{
    const inWell = kindsInWell();
    const kindList = shownKinds().filter(kind => inWell.has(kind));
    const holder = combinedHolder(grid);
    holder.hidden = kindList.length === 0;
    if (!holder.hidden)
    {
        FillTiles(holder.querySelector(selectors.tiles), kindList, null);
    }
}

/** True when every tab of a center tab group is a gallery section that hides, so the group's
 * frame and tabs can hide too; a group with any other pane keeps its tabs. */
export function HidesWholeGroup(memberIds, hides)
{
    return memberIds.every((id) =>
    {
        const kind = KindOfSection(id);
        return kind in gallery.kinds && hides(kind);
    });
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
    const hides = kind => !grouped || !shown.has(kind);
    const panels = GetPanels();
    wellSections(grid).forEach(({ node, kind }) =>
    {
        node.hidden = hides(kind);
        const group = node.closest(TAB_GROUP_SELECTOR);
        if (group)
        {
            const members = LeavesOf(panels, group.dataset[render.dataKeys.node]);
            group.hidden = HidesWholeGroup(members, hides);
        }
    });
    if (grouped)
    {
        grid.querySelector(layout.combinedSelector)?.remove();
        return;
    }
    fillCombined(grid);
}
