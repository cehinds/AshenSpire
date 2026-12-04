// What the dock workspace does when you act on it: activate, close, pin, slide out an auto hide
// pane, drop a dragged pane, float or dock one, and run a dock menu choice. Every change goes
// through the layout, then `host.Refresh()` redraws, saves and updates the Window menu list.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import { FloatRectAt } from './dockFloatRect.js';
import { DockActionTarget } from './dockMenu.js';
import { PanesUnder } from './dockTree.js';

const ZONES = workspace.zones;
const SIDE_ZONES = workspace.sideZones;
const TARGET_KINDS = workspace.targetKinds;
const AUTO_HIDE_ACTION = workspace.dockMenu.autoHideAction;
const CLOSE_ACTION = workspace.dockMenu.closeAction;
const SECTION_ACTIONS = workspace.dockMenu.sectionActions;

export class DockActions
{
    /**
     * host: { layout, registry, panes, flyout, Renderer(), Sections(), Refresh(), ClickTab() }.
     * `origins` remembers where a pane sat before it floated, so a double click can dock it back.
     */
    constructor(host)
    {
        this.host = host;
        this.origins = new Map();
    }

    get #layout()
    {
        return this.host.layout;
    }

    ZoneOfPane(paneId)
    {
        const group = this.#layout.FindGroup(paneId);
        return group
            ? this.#layout.ZoneOf(group.id)
            : null;
    }

    Activate(paneId)
    {
        this.#layout.Activate(paneId);
        this.host.Refresh();
        this.host.ClickTab(paneId);
    }

    // Closing the shown tab shows its neighbour, so Studio opens that tab too.
    Close(paneId)
    {
        if (this.#putBackIfSection(paneId))
        {
            this.host.Refresh();
            return;
        }
        const group = this.#layout.FindGroup(paneId);
        const wasActive = group?.active === paneId;
        this.#layout.Hide(paneId);
        this.host.Refresh();
        if (wasActive && group.active)
        {
            this.host.ClickTab(group.active);
        }
    }

    // Closing a window closes the panes it holds: sections go home, the others are hidden.
    CloseFloat(floatId)
    {
        // A window may hold a split of groups; every pane in it closes.
        const paneIds = PanesUnder(this.#layout, floatId);
        for (const paneId of paneIds)
        {
            if (!this.#putBackIfSection(paneId))
            {
                this.#layout.Hide(paneId);
            }
        }
        this.host.Refresh();
    }

    /** Tears a section out of its host into a pane, floated unless a target says where. */
    TearOffSection(hostName, key, target = null)
    {
        const paneId = this.host.Sections().TearOff(hostName, key);
        if (paneId)
        {
            this.MovePane(paneId, target ?? this.#floatTarget());
        }
        return paneId;
    }

    /** Tears off a section element dropped outside its pane, as a window under the pointer. */
    TearOffSectionAt(sectionElement, point)
    {
        const info = this.host.Sections().HostOf(sectionElement);
        if (!info)
        {
            return null;
        }
        const area = this.host.Renderer().Geometry().workspace;
        return this.TearOffSection(info.host, info.section, {
            kind: TARGET_KINDS.float,
            rect: FloatRectAt(point, area),
        });
    }

    PutBackSection(paneId)
    {
        const isPutBack = this.host.Sections().PutBack(paneId);
        this.host.Refresh();
        return isPutBack;
    }

    TogglePin(paneId)
    {
        const zone = this.ZoneOfPane(paneId);
        if (!SIDE_ZONES.includes(zone))
        {
            return;
        }
        this.host.flyout.Close();
        this.#layout.SetAutoHide(zone, !this.#layout.autoHide[zone]);
        this.host.Refresh();
    }

    // An edge tab slides its pane out over the workspace; the same tab again slides it back.
    EdgeClick(zone, paneId)
    {
        this.host.flyout.Toggle(zone, paneId);
        const opened = this.host.flyout.IsOpen;
        if (opened)
        {
            this.#layout.Activate(paneId);
        }
        this.host.Refresh();
        // An auto-hidden document starts its content (Effects src, Play, Sandbox) when shown.
        if (opened)
        {
            this.host.ClickTab(paneId);
        }
    }

    CloseFlyout()
    {
        if (this.host.flyout.IsOpen)
        {
            this.host.flyout.Close();
            this.host.Refresh();
        }
    }

    // Shows a closed pane; a pane in an auto hide zone slides out instead of being pinned.
    Reveal(paneId)
    {
        if (this.#layout.IsHidden(paneId))
        {
            this.#layout.Show(paneId);
        }
        const zone = this.ZoneOfPane(paneId);
        if (SIDE_ZONES.includes(zone) && this.#layout.autoHide[zone])
        {
            this.host.flyout.Open(zone, paneId);
        }
        this.#layout.Activate(paneId);
        this.host.Refresh();
        // The Studio tab handler starts a document's content (Effects src, Play, Sandbox).
        this.host.ClickTab(paneId);
    }

    // A dragged pane, or every pane of a dragged window, lands on the target as one group.
    Drop(source, target)
    {
        const [first, ...rest] = source.paneIds;
        const exposedBefore = this.#frontTabsOf(source.paneIds);
        this.#rememberOrigins(source.paneIds);
        this.#layout.Move(first, target);
        const group = this.#layout.FindGroup(first);
        for (const paneId of rest)
        {
            this.#layout.Move(paneId, {
                kind: TARGET_KINDS.tab,
                node: group.id,
            });
        }
        this.#layout.Activate(first);
        this.host.Refresh();
        this.#startNewlyShown(exposedBefore, source.paneIds);
        this.host.ClickTab(first);
    }

    // The front tab of each group the moving panes leave, keyed by group id.
    #frontTabsOf(paneIds)
    {
        const fronts = new Map();
        for (const paneId of paneIds)
        {
            const group = this.#layout.FindGroup(paneId);
            if (group)
            {
                fronts.set(group.id, group.active);
            }
        }
        return fronts;
    }

    // A group that lost its front tab shows a neighbour, so Studio starts that one's content too.
    #startNewlyShown(frontsBefore, movedIds)
    {
        for (const [groupId, before] of frontsBefore)
        {
            const now = this.#layout.nodes[groupId]?.active;
            if (now && now !== before && !movedIds.includes(now))
            {
                this.host.ClickTab(now);
            }
        }
    }

    MovePane(paneId, target)
    {
        this.Drop({ paneIds: [paneId] }, target);
    }

    // A floating pane docks back where it came from; a docked one floats.
    ToggleFloat(paneId)
    {
        if (this.ZoneOfPane(paneId) === ZONES.float)
        {
            this.MovePane(paneId, this.#returnTarget(paneId));
            return;
        }
        this.MovePane(paneId, this.#floatTarget());
    }

    RunMenuAction(actionName, args)
    {
        const { paneId } = args;
        if (actionName === SECTION_ACTIONS.tearOff)
        {
            this.TearOffSection(args.host, args.section);
            return;
        }
        if (actionName === SECTION_ACTIONS.putBack)
        {
            this.PutBackSection(paneId);
            return;
        }
        if (actionName === AUTO_HIDE_ACTION)
        {
            this.TogglePin(paneId);
            return;
        }
        if (actionName === CLOSE_ACTION)
        {
            this.Close(paneId);
            return;
        }
        const target = DockActionTarget(actionName, this.#floatRect());
        if (target)
        {
            this.MovePane(paneId, target);
        }
    }

    #putBackIfSection(paneId)
    {
        return Object.hasOwn(this.#layout.sectionPanes, paneId)
            && this.host.Sections().PutBack(paneId);
    }

    #floatRect()
    {
        const area = this.host.Renderer().Geometry().workspace;
        const centre = {
            x: area.left + area.width / 2,
            y: area.top + area.height / 2,
        };
        return FloatRectAt(centre, area);
    }

    #floatTarget()
    {
        return {
            kind: TARGET_KINDS.float,
            rect: this.#floatRect(),
        };
    }

    #rememberOrigins(paneIds)
    {
        for (const paneId of paneIds)
        {
            const group = this.#layout.FindGroup(paneId);
            const zone = this.ZoneOfPane(paneId);
            if (group && zone !== ZONES.float)
            {
                this.origins.set(paneId, {
                    zone,
                    node: group.id,
                });
            }
        }
    }

    // Its old group if that is still there, else its old zone, else its home zone.
    #returnTarget(paneId)
    {
        const origin = this.origins.get(paneId);
        if (origin && this.#layout.nodes[origin.node])
        {
            return {
                kind: TARGET_KINDS.tab,
                node: origin.node,
            };
        }
        const home = ResolvePane(this.#layout.registry, paneId).home;
        return {
            kind: TARGET_KINDS.zone,
            zone: origin?.zone ?? home ?? workspace.fallbackHomeZone,
        };
    }
}
