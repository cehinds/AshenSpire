// What the sections inside panes remember, and the pure rules for them: a pane's section order,
// the height of a card section, and the records of sections torn off into panes of their own.
//
// Sections UI state (kept apart from the panels; saved and restored with the layout)
//   SnapshotSectionsUi(), RestoreSectionsUi(data), ResetSectionsUi()
//   GetSectionOrder(key), SetSectionOrder(key, names)
//   GetSectionHeight(id), SetSectionHeight(id, px), ClearSectionHeight(id)
//   GetPartSize(key), SetPartSize(key, px)
// Pure rules
//   SectionName, OrderKey, SectionRank, RankNames, MoveEntry, SizeSection
// Tear-off records (they live in panels.sectionPanes, so a layout saves them)
//   SectionPaneFor, EnsureSectionPane, EnsurePartPane, PartPaneFor
//   IsTornOff, IsPartTorn, CanTearOff, BesideTarget, TearOffTarget
import sections from '../config/sections.json' with { type: 'json' };
import { ClonePlain, DropTypes, ONE, ZERO, Ids } from './panelsShared.js';
import { GalleryGroupId, InWell, WellGroupOf } from './panelsModelWell.js';
import { HomeTarget, MoveTo } from './panelsModelMove.js';
import { ContainerOf, GroupOf, IsSectionPane, PlacedPanel } from './panelsQueries.js';

const { tearOff, orderKey, size } = sections;
const COUNT_PATTERN = new RegExp(sections.countPattern);
const FIRST_NUMBER = 1;

function newSectionsUi()
{
    return {
        order: {},
        heights: {},
        partSizes: {},
    };
}

let ui = newSectionsUi();

/** A deep copy of the order, heights and part sizes, for the saved layout. */
export function SnapshotSectionsUi()
{
    return ClonePlain(ui);
}

/** Puts a snapshot back; fields it lacks start empty. */
export function RestoreSectionsUi(data)
{
    ui = {
        ...newSectionsUi(),
        ...ClonePlain(data || {}),
    };
}

export function ResetSectionsUi()
{
    ui = newSectionsUi();
}

/** The saved order of the section names under this order key, or undefined. */
export function GetSectionOrder(key)
{
    return ui.order[key]
        ? [...ui.order[key]]
        : undefined;
}

export function SetSectionOrder(key, names)
{
    ui.order[key] = [...names];
}

export function GetSectionHeight(id)
{
    return ui.heights[id];
}

export function SetSectionHeight(id, pixels)
{
    ui.heights[id] = pixels;
}

export function ClearSectionHeight(id)
{
    delete ui.heights[id];
}

export function GetPartSize(key)
{
    return ui.partSizes[key];
}

export function SetPartSize(key, pixels)
{
    ui.partSizes[key] = pixels;
}

/** A section's name: its label text without a trailing count such as (12). */
export function SectionName(labelText)
{
    return labelText.replace(COUNT_PATTERN, '').trim();
}

/** The key a pane's section order is stored under: the pane id and its sorted names. */
export function OrderKey(paneId, names)
{
    return paneId + orderKey.separator + [...names].sort().join(orderKey.nameSeparator);
}

/** Where a name sorts: its place in the saved order; a name the order lacks follows them. */
export function SectionRank(order, name)
{
    if (!order)
    {
        return ZERO;
    }
    const position = order.indexOf(name);
    return position < ZERO
        ? order.length
        : position;
}

/** The names in the saved order; a name the order does not know follows the known ones. */
export function RankNames(names, order)
{
    return [...names].sort(
        (first, second) => SectionRank(order, first) - SectionRank(order, second),
    );
}

/** The entries after the one at `from` moves to the drop slot (0 to entries.length). */
export function MoveEntry(entries, from, slot)
{
    const moved = [...entries];
    const [entry] = moved.splice(from, ONE);
    const target = slot > from
        ? slot - ONE
        : slot;
    moved.splice(target, ZERO, entry);
    return moved;
}

/** A section's height after a drag: at least minPx, and its content height when it is close. */
export function SizeSection(dragged, natural)
{
    const raw = Math.max(size.minPx, Math.round(dragged));
    const fits = Math.abs(raw - natural) <= size.snapPx;
    return {
        height: fits
            ? natural
            : raw,
        fits,
        stored: fits
            ? undefined
            : raw,
    };
}

function sameView(record, currentView)
{
    return Object.entries(record.view || {})
        .every(([key, value]) => currentView[key] === value);
}

function findRecord(panels, matches)
{
    return Object.keys(panels.sectionPanes).find((id) => matches(panels.sectionPanes[id])) || null;
}

/** The torn-off pane of a section of this host (in the view shown now), or null. */
export function SectionPaneFor(panels, host, name, currentView = {})
{
    return findRecord(
        panels,
        (record) => record.host === host && record.name === name && !record.part
            && sameView(record, currentView),
    );
}

/** The torn-off pane of a part of this host, or null. */
export function PartPaneFor(panels, host, partId, currentView = {})
{
    return findRecord(
        panels,
        (record) => record.host === host && record.part === partId
            && sameView(record, currentView),
    );
}

function newSectionPaneId(panels)
{
    let number = FIRST_NUMBER;
    while (panels.sectionPanes[Ids.sectionPanePrefix + number])
    {
        number += ONE;
    }
    return Ids.sectionPanePrefix + number;
}

/** The pane id of this section's record, made when it has none; the pane is not placed yet. */
export function EnsureSectionPane(panels, host, name, currentView = {})
{
    const found = SectionPaneFor(panels, host, name, currentView);
    if (found)
    {
        return found;
    }
    const id = newSectionPaneId(panels);
    panels.sectionPanes[id] = {
        host,
        name,
        view: { ...currentView },
    };
    return id;
}

/** The pane id of this part's record, made when it has none. */
export function EnsurePartPane(panels, host, part, currentView = {})
{
    const found = PartPaneFor(panels, host, part.id, currentView);
    if (found)
    {
        return found;
    }
    const id = newSectionPaneId(panels);
    panels.sectionPanes[id] = {
        host,
        name: part.name,
        part: part.id,
        view: { ...currentView },
    };
    return id;
}

/** True while the section has a pane of its own that is placed; it then hides in its host. */
export function IsTornOff(panels, host, name, currentView = {})
{
    const id = SectionPaneFor(panels, host, name, currentView);
    return Boolean(id) && PlacedPanel(panels, id);
}

/** True while the part has a pane of its own that is placed. */
export function IsPartTorn(panels, host, partId, currentView = {})
{
    const id = PartPaneFor(panels, host, partId, currentView);
    return Boolean(id) && PlacedPanel(panels, id);
}

/** False for panes that never give a section up, and for a torn-off section's own pane. */
export function CanTearOff(panels, host)
{
    return Boolean(host)
        && !tearOff.skipHosts.includes(host)
        && !IsSectionPane(panels, host);
}

/** Where a new pane opens next to the host: beside it, or the well, or a float beside it. */
export function BesideTarget(panels, id, host)
{
    if (ContainerOf(panels, host) || GroupOf(panels, host))
    {
        return {
            type: DropTypes.split,
            node: host,
            side: tearOff.besideSide,
        };
    }
    if (InWell(panels, host))
    {
        return {
            type: DropTypes.wellSplit,
            side: tearOff.besideSide,
            group: WellGroupOf(panels, host),
        };
    }
    const rect = panels.floats[host];
    return rect
        ? {
            type: DropTypes.float,
            rect: {
                ...rect,
                x: rect.x + rect.w + tearOff.floatBesideGapPx,
            },
        }
        : HomeTarget(panels, id);
}

/** The drop target of one tear-off choice: "beside", "well" or "float". */
export function TearOffTarget(panels, id, host, choice)
{
    if (choice === tearOff.choices.beside)
    {
        return BesideTarget(panels, id, host);
    }
    if (choice === tearOff.choices.well)
    {
        return {
            type: DropTypes.well,
            group: GalleryGroupId(panels),
        };
    }
    return {
        type: DropTypes.float,
        rect: {
            ...tearOff.floatOrigin,
            ...tearOff.floatSize,
        },
    };
}

/** Makes the section's pane and places it where the choice says; returns the pane id. */
export function TearOffSection(panels, record, choice, currentView = {})
{
    const id = record.part
        ? EnsurePartPane(panels, record.host, record.part, currentView)
        : EnsureSectionPane(panels, record.host, record.name, currentView);
    MoveTo(panels, id, TearOffTarget(panels, id, record.host, choice));
    return id;
}
