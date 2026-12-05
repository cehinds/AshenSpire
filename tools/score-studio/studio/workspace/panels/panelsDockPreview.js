// What a dragged dock edge shows while the pointer moves: the dock's new width, and the width
// the open dock beside it gives way to, so the preview is what a release stores.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { Pixels } from '../kit/el.js';
import { SqueezeOtherSide } from './panelsSizing.js';

const { zoneVars } = dragConfig;

/** Sets the size variables on the body for a dock snap { size, collapse, total }. */
export function PreviewDockSizes(body, zone, snap, panels, zoneFit)
{
    const shown = snap.collapse
        ? zoneFit.tabStripPx
        : snap.size;
    body.style.setProperty(zoneVars[zone], Pixels(shown));
    const squeezed = snap.collapse
        ? null
        : SqueezeOtherSide(panels, zone, snap.size, snap.total, zoneFit);
    if (squeezed)
    {
        body.style.setProperty(zoneVars[squeezed.zone], Pixels(squeezed.size));
    }
}
