// Row B's filter button (B3): the kit's filter popover listing Studio's types and classes, with
// a More group for Studio's own card filters. The choices live in the shared filter state; the
// Studio class and sort choices and the legacy card filters follow it.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowBConfig.js';
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { ResolveComponent } from '../kit/components.js';
import { FilterChanges, FilterPopover } from '../kit/filterPopover.js';
import { AnchorMenu, CloseMenu, OpenMenuAnchor, PlaceMenu } from '../kit/menu.js';
import {
    GalleryFilterState,
    KindCounts,
    NotifyGalleryFilter,
} from './galleryFilterState.js';
import { ResetStudioFilters, StudioFilterRows } from './rowBStudioFilters.js';

const { filter: filterConfig, ids, studioFilters, textKeys } = rowB;
const NONE = 0;

function textOf(section, id)
{
    return StudioText(`${section}.${id}`);
}

/** The words the popover needs: type and sort labels and tips, and the class names with tips. */
export function FilterVocabulary(classNames)
{
    const classTips = {};
    for (const name of classNames)
    {
        classTips[name] = name === filterConfig.classlessName
            ? StudioText(textKeys.classless)
            : StudioText(textKeys.classTip, { class: name });
    }
    const labelsOf = (section, list) => Object.fromEntries(
        list.map(id => [id, textOf(section, id)]),
    );
    return {
        kindLabels: labelsOf(textKeys.kinds, filterConfig.kinds),
        kindTips: labelsOf(textKeys.kindTips, filterConfig.kinds),
        classes: classNames,
        classTips,
        sorts: filterConfig.sorts.map(id => [id, textOf(textKeys.sorts, id)]),
        sortTips: labelsOf(textKeys.sortTips, filterConfig.sorts),
    };
}

/** How many of Studio's own filters narrow the gallery. */
export function StudioFilterChanges(filter)
{
    const studio = filter.studio;
    const all = studioFilters.allValue;
    const costChanges = (studioFilters.costFilters || [])
        .map(spec => Boolean(studio[spec.id] && studio[spec.id] !== all));
    return [
        studio.rank !== all,
        studio.shifted,
        ...costChanges,
        studio.deck !== all,
    ].filter(Boolean).length;
}

/** The badge number: the kit's three groups plus Studio's own filters. */
export function FilterBadgeCount(filter, classNames)
{
    const kitChanges = FilterChanges(filter, { classes: classNames });
    return kitChanges + StudioFilterChanges(filter);
}

function paintBadge()
{
    const { filter, classNames } = GalleryFilterState();
    const badge = document.getElementById(ids.filterCount);
    const changes = FilterBadgeCount(filter, classNames);
    badge.hidden = changes === NONE;
    badge.textContent = String(changes);
}

// The kit rebuilds the whole menu on every change, so the More group goes after each rebuild.
function keepMoreGroup(menuNode, buildRows)
{
    const rebuild = menuNode.replaceChildren.bind(menuNode);
    menuNode.replaceChildren = (...nodes) => rebuild(...nodes, ...buildRows());
    menuNode.append(...buildRows());
}

function openPopover(button, rows)
{
    const state = GalleryFilterState();
    const options = {
        deployedToggle: false,
        vocabulary: FilterVocabulary(state.classNames),
        onClear: () => ResetStudioFilters(state.filter),
    };
    const refresh = () =>
    {
        NotifyGalleryFilter();
        paintBadge();
    };
    const menuNode = FilterPopover(state.filter, KindCounts(rows()), refresh, options);
    keepMoreGroup(menuNode, () => StudioFilterRows(state.filter, refresh));
    PlaceMenu(menuNode, button);
    AnchorMenu(button);
}

/** Makes the filter button open the popover; rows() gives the rows the counts come from. */
export function BindGalleryFilter(button, rows)
{
    button.classList.add(...ResolveComponent(kit.componentNames.filter).html.classes);
    button.dataset[kit.menu.anchorDataKey] = kit.menu.anchorDataValue;
    button.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        if (OpenMenuAnchor() === button)
        {
            CloseMenu();
            return;
        }
        CloseMenu();
        openPopover(button, rows);
    });
    paintBadge();
}

/** Shows the badge again after the state changed from elsewhere. */
export function RepaintFilterBadge()
{
    paintBadge();
}
