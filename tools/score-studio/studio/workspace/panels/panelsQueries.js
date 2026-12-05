// Read-only questions about where panes sit. Pure: every function takes the panels, which are
// complete (see NormalizePanels), and never changes them.
import { InWell } from './panelsModelWell.js';
import {
    Axes,
    DOCK_ZONES,
    HasPrefix,
    Ids,
    ONE,
    ZERO,
    Zones,
} from './panelsShared.js';

export const HomeKinds = Object.freeze(
    {
        Zone: 'zone',
        Split: 'split',
        Group: 'group',
        Stack: 'stack',
    },
);

export function IsSplit(id)
{
    return HasPrefix(id, Ids.splitPrefix);
}

export function IsDockStack(id)
{
    return HasPrefix(id, Ids.dockStackPrefix);
}

export function IsTabGroup(panels, id)
{
    return id in panels.tabs;
}

export function IsSectionPane(panels, id)
{
    return HasPrefix(id, Ids.sectionPanePrefix) && Boolean(panels.sectionPanes[id]);
}

export function SplitAxis(panels, id)
{
    return panels.splitDir[id] === Axes.row
        ? Axes.x
        : Axes.y;
}

/** The axis a container lays its panes along: the bottom dock runs across, the rest stack. */
export function ContainerAxis(panels, key)
{
    if (key === `${Ids.zoneKeyPrefix}${Zones.bottom}`)
    {
        return Axes.x;
    }
    if (IsSplit(key))
    {
        return SplitAxis(panels, key);
    }
    return Axes.y;
}

export function ZoneOf(panels, id)
{
    return DOCK_ZONES.find((zone) => panels.zones[zone].includes(id));
}

/** The list that holds the pane and its key, or null when it is floating, hidden or in the well. */
export function ContainerOf(panels, id)
{
    const inTree = Object.keys(panels.tree).find((key) => panels.tree[key].includes(id));
    if (inTree)
    {
        return { list: panels.tree[inTree], key: inTree };
    }
    const inZone = Object.keys(panels.zones).find((key) => panels.zones[key].includes(id));
    if (inZone)
    {
        return { list: panels.zones[inZone], key: `${Ids.zoneKeyPrefix}${inZone}` };
    }
    return null;
}

export function AncestorsOf(panels, id)
{
    const parent = Object.keys(panels.tree).find((key) => panels.tree[key].includes(id));
    return parent
        ? [parent, ...AncestorsOf(panels, parent)]
        : [];
}

/** True when the id is the ancestor or sits anywhere below it. */
export function IsWithin(panels, id, ancestor)
{
    if (id === ancestor)
    {
        return true;
    }
    return (panels.tree[ancestor] || []).some((child) => IsWithin(panels, id, child));
}

/** The tab group that holds the pane, if any. */
export function GroupOf(panels, id)
{
    return Object.keys(panels.tabs).find((group) => panels.tree[group].includes(id));
}

export function HiddenZoneOf(panels, id)
{
    return Object.keys(panels.paneHidden)
        .find((zone) => panels.paneHidden[zone].includes(id)) || null;
}

/** The hidden entry that holds this pane: itself, or a group, stack or split it sits in. */
export function HiddenEntryOf(panels, id)
{
    return [id, ...AncestorsOf(panels, id)].find((key) => HiddenZoneOf(panels, key)) || null;
}

/** The dock a pane pins to: its own zone, or the zone of the tab group it sits in. */
export function DockZoneOf(panels, id)
{
    const chain = [id, ...AncestorsOf(panels, id)];
    const docked = chain.map((key) => ZoneOf(panels, key)).find(Boolean);
    return docked || chain.map((key) => HiddenZoneOf(panels, key)).find(Boolean) || null;
}

export function PlacedPanel(panels, id)
{
    return Boolean(
        ContainerOf(panels, id)
        || panels.floats[id]
        || InWell(panels, id)
        || HiddenZoneOf(panels, id),
    );
}

/** True when a pane or container sits somewhere visible: up its chain to a dock, float or well. */
export function IsReachable(panels, key, seen = new Set())
{
    if (key.startsWith(Ids.zoneKeyPrefix))
    {
        return true;
    }
    if (seen.has(key))
    {
        return false;
    }
    seen.add(key);
    if (panels.floats[key] || InWell(panels, key) || HiddenZoneOf(panels, key))
    {
        return true;
    }
    const owner = ContainerOf(panels, key);
    return Boolean(owner) && IsReachable(panels, owner.key, seen);
}

export function FlexOf(panels, id)
{
    return panels.flex[id] || ONE;
}

/** The panes under an entry, leaves only: a stack or split lists its members, a pane itself. */
export function LeavesOf(panels, id)
{
    const children = panels.tree[id];
    return children && children.length
        ? children.flatMap((child) => LeavesOf(panels, child))
        : [id];
}

/** The tabs an entry stands for on a dock edge. */
export function ZoneEntryTabs(panels, id)
{
    if (IsSplit(id))
    {
        return panels.tree[id].flatMap((member) => ZoneEntryTabs(panels, member));
    }
    if (IsTabGroup(panels, id))
    {
        return [id];
    }
    return panels.tree[id] && panels.tree[id].length
        ? panels.tree[id]
        : [id];
}

/** Every tab a dock can show on its edge: docked panes, then the ones hidden on their own. */
export function ZoneTabs(panels, zone)
{
    return [...panels.zones[zone], ...panels.paneHidden[zone]]
        .flatMap((id) => ZoneEntryTabs(panels, id));
}

export function WholeDockHidden(panels, zone)
{
    return Boolean(panels.autoHide[zone] || !panels.zones[zone].length);
}

/** The pane each top-level entry shows: a tab group shows its active tab. */
export function ShownPaneOf(panels, id)
{
    return IsTabGroup(panels, id)
        ? panels.tabs[id]
        : id;
}

/** A dock whose shown panes are all folded shrinks to their headers, like VS. */
export function ZoneAllFolded(panels, zone, isFolded)
{
    const shown = panels.zones[zone].map((id) => ShownPaneOf(panels, id));
    return shown.length > ZERO
        && shown.every((id) => isFolded(`${Ids.nodeFoldPrefix}${id}`));
}

/** How many panes a dock holds, counting every member of a tab group. */
export function DockPaneCount(panels, zone)
{
    const expand = (id) => (IsTabGroup(panels, id)
        ? panels.tree[id]
        : [id]);
    return panels.zones[zone].flatMap((id) => ZoneEntryTabs(panels, id)).flatMap(expand).length;
}

/** The tab groups an edge strip shows, each as the list of its tabs. */
export function EdgeTabGroups(panels, zone)
{
    const ids = WholeDockHidden(panels, zone)
        ? ZoneTabs(panels, zone)
        : panels.paneHidden[zone].flatMap((id) => ZoneEntryTabs(panels, id));
    return ids.map((id) => (IsTabGroup(panels, id)
        ? [...panels.tree[id]]
        : [id]));
}

/** The tab an edge flyout shows: the remembered one when it is on the strip, else the first. */
export function ShownEdgeTab(panels, zone, flyoutTab)
{
    const tabs = EdgeTabGroups(panels, zone).flat();
    return tabs.includes(flyoutTab)
        ? flyoutTab
        : tabs[ZERO];
}

/** The list a container key names: a dock (zone:left) or a tree entry; null when there is none. */
export function ListForKey(panels, key)
{
    if (!key)
    {
        return null;
    }
    if (key.startsWith(Ids.zoneKeyPrefix))
    {
        return panels.zones[key.slice(Ids.zoneKeyPrefix.length)] || null;
    }
    return panels.tree[key] || null;
}

export function HomeKind(panels, key)
{
    if (key.startsWith(Ids.zoneKeyPrefix))
    {
        return HomeKinds.Zone;
    }
    if (IsSplit(key))
    {
        return HomeKinds.Split;
    }
    return IsTabGroup(panels, key)
        ? HomeKinds.Group
        : HomeKinds.Stack;
}

/** The key of the list that holds a pane, hidden lists included. */
export function ContainerKeyOf(panels, id)
{
    const owner = ContainerOf(panels, id);
    if (owner)
    {
        return owner.key;
    }
    const zone = HiddenZoneOf(panels, id);
    return zone
        ? `${Ids.hiddenKeyPrefix}${zone}`
        : null;
}

export function ListForContainerKey(panels, key)
{
    return key.startsWith(Ids.hiddenKeyPrefix)
        ? panels.paneHidden[key.slice(Ids.hiddenKeyPrefix.length)]
        : ListForKey(panels, key);
}
