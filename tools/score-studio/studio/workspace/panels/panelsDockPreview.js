// What a dragged dock edge shows while the pointer moves: the dock's new width, and the width
// the dock beside it will have once the release is stored, so the preview is the result.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { Pixels } from '../kit/el.js';
import { SetAutoHide } from './panelsModelDocks.js';
import { ClonePlain, Zones } from './panelsShared.js';
import { StoreZoneSize, ZoneSizeCss } from './panelsSizing.js';
import { IsFolded } from './panelsStore.js';

const { zoneVars } = dragConfig;

/** The panels as they will be once the snap is released, on a copy. */
function releasedPanels(panels, zone, snap, zoneFit)
{
    const released = ClonePlain(panels);
    if (snap.collapse)
    {
        SetAutoHide(released, zone, true);
        return released;
    }
    StoreZoneSize(released, zone, snap, zoneFit);
    return released;
}

function previewOtherSide(body, zone, snap, panels, zoneFit)
{
    const other = Zones.sides.find((side) => side !== zone);
    const released = releasedPanels(panels, zone, snap, zoneFit);
    body.style.setProperty(zoneVars[other], ZoneSizeCss(released, other, zoneFit, IsFolded));
}

/** Sets the size variables on the body for a dock snap { size, collapse, total }. */
export function PreviewDockSizes(body, zone, snap, panels, zoneFit)
{
    const shown = snap.collapse
        ? zoneFit.tabStripPx
        : snap.size;
    body.style.setProperty(zoneVars[zone], Pixels(shown));
    if (zone !== Zones.bottom)
    {
        previewOtherSide(body, zone, snap, panels, zoneFit);
    }
}
