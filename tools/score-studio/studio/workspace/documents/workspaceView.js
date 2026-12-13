// Only UI state crosses editor boundaries. Record data and project undo belong to Studio.
import navigation from './navigation.json' with { type: 'json' };
import { StudioUi } from '../../studioState.js';
import { SelectEntry } from '../gallery/galleryActions.js';
import { SyncStudioSearch } from '../gallery/rowBStudio.js';
import rowB from '../config/rowBConfig.js';
import {
    EntriesSourceRows,
    GalleryFilterState,
    NotifyGalleryFilter,
} from '../gallery/galleryFilterState.js';
import { RequestGalleryRedraw } from '../gallery/galleryRedraw.js';
import {
    CurrentView,
    DeferBrowse,
    InspectorPin,
    InspectorTarget,
    PendingSelection,
    SetCurrentView,
    SetInspectorPin,
} from '../inspector/inspectorState.js';
import { GetPanels, MutatePanels } from '../panels/panelsStore.js';
import { AllGroups } from '../panels/panelsModelWell.js';
import { MembersOf } from '../panels/panelsQueries.js';
import { ContentLocation, RestoreContentLocation } from '../../../contentEditor/contentEditor.js';

const encoded = value =>
    JSON.stringify(value, (key, part) =>
        part instanceof Set
            ? [...part]
            : part);
const equal = (left, right) => encoded(left) === encoded(right);

function tabsOf(panels)
{
    const wells = AllGroups(panels).map(group => [group.id, group.active]);
    return {
        wells: Object.fromEntries(wells),
        tabs: {
            ...panels.tabs,
        },
    };
}

function restoreTabs({ wells, tabs })
{
    if (equal(tabsOf(GetPanels()), { wells, tabs }))
    {
        return;
    }
    MutatePanels(live =>
    {
        for (const group of AllGroups(live))
        {
            const active = wells[group.id];
            if (group.tabs.includes(active))
            {
                group.active = active;
            }
        }
        for (const [group, active] of Object.entries(tabs))
        {
            if (Object.hasOwn(live.tabs, group) && MembersOf(live, group).includes(active))
            {
                live.tabs[group] = active;
            }
        }
    });
}

function filterOf()
{
    const {
        filter,
        query,
        grouped,
        combinedByType,
    } = GalleryFilterState();
    return {
        filter,
        query,
        grouped,
        combinedByType,
    };
}

function restoreFilter(filters)
{
    if (equal(filters, filterOf()))
    {
        return;
    }
    Object.assign(GalleryFilterState(), structuredClone(filters));
    const search = document.getElementById(rowB.ids.search);
    if (search)
    {
        search.value = filters.query;
    }
    SyncStudioSearch(filters.query);
    NotifyGalleryFilter();
}

function inspection()
{
    return {
        target: InspectorTarget(),
        view: CurrentView(),
        pin: InspectorPin(),
        pending: PendingSelection(),
    };
}

function restoreInspector(saved)
{
    if (equal(inspection(), saved))
    {
        return;
    }
    const {
        target,
        view,
        pin,
        pending,
    } = saved;
    const rows = EntriesSourceRows();
    const find = reference =>
        rows.find(row => row.id === reference?.id && row.kind === reference?.kind);
    const selected = find(target);
    if (target && !selected)
    {
        return;
    }
    SetInspectorPin(null);
    if (selected && !equal(target, InspectorTarget()))
    {
        SelectEntry(selected);
    }
    SetInspectorPin(pin);
    if (pending && find(pending))
    {
        DeferBrowse(pending);
    }
    SetCurrentView(view);
    RequestGalleryRedraw();
}

/**
 * Capture references and controls only. Typing in a filter updates the current visit.
 * @returns {object} Portable view state within the active project.
 */
export function CaptureView()
{
    const project = StudioUi.projectSession?.Id;
    const inspector = inspection();
    const tabs = tabsOf(GetPanels());
    const rules = document.querySelector(navigation.content)?.getClientRects().length
        ? ContentLocation()
        : null;
    return {
        workspace: true,
        identity: encoded([
            project,
            inspector,
            tabs,
            rules?.section,
        ]),
        project,
        inspector,
        tabs,
        rules,
        filters: structuredClone(filterOf()),
    };
}

/**
 * Restore only references still available in the same project.
 * @param {object} saved Previously visited workspace.
 * @returns {Promise<boolean>} Whether the project still owns this visit.
 */
export async function RestoreView(saved)
{
    if (saved.project !== StudioUi.projectSession?.Id)
    {
        return false;
    }
    restoreFilter(saved.filters);
    restoreInspector(saved.inspector);
    restoreTabs(saved.tabs);
    if (saved.rules && !equal(saved.rules, ContentLocation()))
    {
        await RestoreContentLocation(saved.rules);
    }
    return true;
}
