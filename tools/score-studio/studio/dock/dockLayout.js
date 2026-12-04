// The dock workspace's layout model: tab groups and splits in zones, floats, hidden panes, and
// every move. Pure data, no DOM and no storage; the renderer draws what this holds.
// The node classes, tree helpers, normalising, moves and JSON reading live in their own modules.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { ResolveExtends } from './dockConfig.js';
import { MovePane } from './dockMoves.js';
import {
    RegistryWithSections,
    SectionPaneId,
} from './dockSectionPanes.js';
import {
    Clamp,
    IsUsableSizes,
    ONE,
    Split,
    TabGroup,
} from './dockNodes.js';
import { NormalizeLayout } from './dockNormalize.js';
import {
    LayoutToJSON,
    LoadLayout,
} from './dockSerialize.js';
import {
    AssertSideZone,
    FindGroup,
    HomeZone,
    PlaceInZone,
    RememberedZone,
    ZoneOf,
} from './dockTree.js';

const ZONES = workspace.zones;
const ZONE_SIZES = workspace.zoneSizes;

export class DockLayout
{
    constructor(registry)
    {
        this.registry = registry;
        this.nextNumber = ONE;
        this.version = workspace.version;
        this.nodes = {};
        this.zones = {
            [ZONES.left]: [],
            [ZONES.right]: [],
            [ZONES.bottom]: [],
            [ZONES.center]: null,
        };
        this.floats = {};
        this.zoneSizes = {};
        this.autoHide = {};
        this.hidden = {};
        this.sectionPanes = {};
        this.remembered = {};
    }

    // Adds missing registry panes to their home zone and drops unknown pane ids.
    static FromJSON(json, registry)
    {
        const layout = new DockLayout(registry);
        LoadLayout(layout, json);
        return layout;
    }

    // Resolves the named layout's extends chain, then applies its hide and open lists.
    static FromConfig(layoutsConfig, name, registry)
    {
        const { hide = [], open = [], ...state } = ResolveExtends(layoutsConfig.layouts, name);
        const layout = DockLayout.FromJSON(state, registry);
        for (const paneId of hide)
        {
            layout.Hide(paneId);
        }
        for (const paneId of open)
        {
            layout.Show(paneId);
            layout.Activate(paneId);
        }
        return layout;
    }

    ToJSON()
    {
        return LayoutToJSON(this);
    }

    /**
     * Keeps where a pane sits, for a pane that is about to leave (its feature goes off) and
     * should return there. False when the pane is not in a group.
     */
    RememberPlace(paneId)
    {
        if (this.IsHidden(paneId))
        {
            this.remembered[paneId] = {
                ...this.hidden[paneId],
                wasHidden: true,
            };
            return true;
        }
        const group = this.FindGroup(paneId);
        if (!group)
        {
            return false;
        }
        this.remembered[paneId] = {
            zone: this.ZoneOf(group.id),
            node: group.id,
            index: group.children.indexOf(paneId),
            wasFront: group.active === paneId,
        };
        return true;
    }

    /** Makes a pane for a section torn off `host`, placed at its home zone; returns its id. */
    AddSectionPane(host, section)
    {
        const paneId = SectionPaneId(host, section);
        this.sectionPanes[paneId] = {
            host,
            section,
        };
        this.registry = RegistryWithSections(this.registry, this.sectionPanes);
        PlaceInZone(this, paneId, HomeZone(this, paneId));
        this.Normalize();
        return paneId;
    }

    /** Takes a section pane out of the layout, wherever it is; false when it is not one. */
    RemoveSectionPane(paneId)
    {
        if (!Object.hasOwn(this.sectionPanes, paneId))
        {
            return false;
        }
        this.FindGroup(paneId)?.Remove(paneId);
        delete this.hidden[paneId];
        delete this.sectionPanes[paneId];
        this.registry = RegistryWithSections(this.registry, this.sectionPanes);
        delete this.registry.panes[paneId];
        this.Normalize();
        return true;
    }

    /** Takes over another layout's state in place, so everything holding this layout follows. */
    Adopt(other)
    {
        this.version = other.version;
        this.nodes = other.nodes;
        this.zones = other.zones;
        this.floats = other.floats;
        this.zoneSizes = other.zoneSizes;
        this.autoHide = other.autoHide;
        this.hidden = other.hidden;
        this.nextNumber = other.nextNumber;
        this.sectionPanes = other.sectionPanes;
        this.remembered = other.remembered;
        this.registry = other.registry;
    }

    FindGroup(paneId)
    {
        return FindGroup(this, paneId);
    }

    IsHidden(paneId)
    {
        return Object.hasOwn(this.hidden, paneId);
    }

    ZoneOf(nodeId)
    {
        return ZoneOf(this, nodeId);
    }

    // Returns false when the move changed nothing.
    Move(paneId, target)
    {
        return MovePane(this, paneId, target);
    }

    Hide(paneId)
    {
        const group = this.FindGroup(paneId);
        if (!group)
        {
            return false;
        }
        this.hidden[paneId] = {
            zone: this.ZoneOf(group.id),
            node: group.id,
            index: group.children.indexOf(paneId),
        };
        group.Remove(paneId);
        this.Normalize();
        return true;
    }

    // Back to its old group if that exists, else a group in its old zone, else its home zone.
    Show(paneId)
    {
        const remembered = this.hidden[paneId];
        if (!remembered)
        {
            return false;
        }
        delete this.hidden[paneId];
        const group = this.nodes[remembered.node];
        if (group instanceof TabGroup)
        {
            group.Insert(paneId, remembered.index);
        }
        else
        {
            const zone = RememberedZone(remembered) ?? HomeZone(this, paneId);
            PlaceInZone(this, paneId, zone);
        }
        this.Normalize();
        return true;
    }

    SetAutoHide(zone, on)
    {
        AssertSideZone(zone);
        this.autoHide[zone] = Boolean(on);
    }

    Activate(paneId)
    {
        const group = this.FindGroup(paneId);
        if (!group)
        {
            return false;
        }
        group.active = paneId;
        return true;
    }

    Resize(nodeId, sizes)
    {
        const node = this.nodes[nodeId];
        if (!(node instanceof Split))
        {
            throw new Error(`Dock layout: "${nodeId}" is not a split`);
        }
        if (!IsUsableSizes(sizes, node.children.length))
        {
            throw new Error(`Dock layout: bad sizes for split "${nodeId}"`);
        }
        node.sizes = [...sizes];
        node.NormalizeSizes();
    }

    // Returns the size kept after clamping to the zone's limits.
    SetZoneSize(zone, pixels)
    {
        AssertSideZone(zone);
        if (!Number.isFinite(pixels))
        {
            throw new Error(`Dock layout: bad size for zone "${zone}"`);
        }
        const limits = ZONE_SIZES[zone];
        this.zoneSizes[zone] = Clamp(pixels, limits.min, limits.max);
        return this.zoneSizes[zone];
    }

    // Drops empty containers, replaces one-child splits by the child, renormalises sizes.
    Normalize()
    {
        NormalizeLayout(this);
    }
}
