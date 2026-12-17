// A trial run: pushes layout panels through the same read and edit paths the dock uses, so a
// layout that would throw while drawing or editing is refused before it is kept. Pure.
import {
    HidePane,
    ShowPane,
} from './panelsModelDocks.js';
import { HomeTarget, MoveTo } from './panelsModelMove.js';
import {
    AllGroups,
    GalleryGroupId,
} from './panelsModelWell.js';
import { NormalizeLayout } from './panelsNormalize.js';
import {
    AncestorsOf,
    ContainerOf,
    DockPaneCount,
    DockZoneOf,
    EdgeTabGroups,
    LeavesOf,
    PlacedPanel,
    ZoneTabs,
} from './panelsQueries.js';
import { ZoneSizeCss } from './panelsSizing.js';
import {
    ClonePlain,
    DOCK_ZONES,
    PaneConfig,
    ZoneFitConfig,
} from './panelsShared.js';

const NOT_FOLDED = () => false;

function referencedIds(panels)
{
    const listed = [
        ...Object.values(panels.zones),
        ...Object.values(panels.paneHidden),
        ...Object.values(panels.tree),
    ].flat();
    const keyed = [...Object.keys(panels.floats), ...Object.keys(panels.tabs)];
    const knownPanes = PaneConfig.panes.map((pane) => pane.id);
    return [...new Set([...listed, ...keyed, ...knownPanes])];
}

function readEverything(panels, ids)
{
    DOCK_ZONES.forEach((zone) =>
    {
        EdgeTabGroups(panels, zone);
        ZoneTabs(panels, zone);
        DockPaneCount(panels, zone);
        ZoneSizeCss(panels, zone, ZoneFitConfig.zoneFit, NOT_FOLDED);
    });
    ids.forEach((id) =>
    {
        LeavesOf(panels, id);
        AncestorsOf(panels, id);
        DockZoneOf(panels, id);
        ContainerOf(panels, id);
        PlacedPanel(panels, id);
    });
    AllGroups(panels);
    GalleryGroupId(panels);
}

function editEverything(panels, ids)
{
    ids.filter((id) => PlacedPanel(panels, id)).forEach((id) =>
    {
        const copy = ClonePlain(panels);
        HidePane(copy, id);
        ShowPane(copy, id);
        MoveTo(copy, id, HomeTarget(copy, id));
    });
}

/** True when these panels normalise, read and edit through the dock's own paths without error. */
export function LayoutSurvivesTrial(panels)
{
    try
    {
        const normalised = NormalizeLayout(ClonePlain(panels));
        const ids = referencedIds(normalised);
        readEverything(normalised, ids);
        editEverything(normalised, ids);
        return true;
    }
    catch
    {
        return false;
    }
}
