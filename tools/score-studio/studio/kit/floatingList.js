// Floats a dropdown list over every panel: section overflow cannot clip it, and it follows its
// anchor while the page scrolls.
import config from './floatingList.json' with { type: 'json' };
import {
    LowerFromTopLayer,
    RaiseToTopLayer,
} from './topLayer.js';

import { DismissGroup, FloatSurface, SurfaceKinds } from './floatingSurface.js';

/** Pin the dropdown to its anchor until released or the host is hidden. */
export function FloatList(list, anchor, onLost = () => undefined)
{
    const group = DismissGroup(SurfaceKinds.picker, onLost);
    const detach = [group.Bind(anchor), group.Bind(list)];
    let stop;
    let closed = false;
    const release = () =>
    {
        if (!closed)
        {
            closed = true;
            stop?.();
            detach.forEach((remove) => remove());
            LowerFromTopLayer(list);
        }
    };
    RaiseToTopLayer(list);
    list.style.zIndex = config.zIndex;
    stop = FloatSurface(anchor, list, {
        gap: config.gapPx,
        placement: config.placement.list,
        matchWidth: true,
        onLost: () =>
        {
            release();
            onLost();
        },
    });
    if (closed)
    {
        stop();
    }
    return release;
}
