// What a dragged dock edge shows while the pointer moves: the dock's new width, and the width
// the open dock beside it gives way to, so the preview is what a release stores.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { Pixels } from '../kit/el.js';
import { Zones } from './panelsShared.js';
import { SqueezeOtherSide, ZoneSizeCss } from './panelsSizing.js';
import { IsFolded } from './panelsStore.js';

const { zoneVars } = dragConfig;

function previewOtherSide(body, zone, snap, panels, zoneFit)
{
    const other = Zones.sides.find((side) => side !== zone);
    const squeezed = snap.collapse
        ? null
        : SqueezeOtherSide(panels, zone, snap.size, snap.total, zoneFit);
    const width = squeezed
        ? Pixels(squeezed.shown)
        : ZoneSizeCss(panels, other, zoneFit, IsFolded);
    body.style.setProperty(zoneVars[other], width);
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
