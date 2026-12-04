// Starts the Debug tools: the log level filter always, the overlay (labels, outlines, unwired
// highlights) where the environment shows the Debug menu.
import debug from '../config/debug.json' with { type: 'json' };
import { KitFrame } from '../kit/kitHost.js';
import { InstallDebugOutput } from './debugOutput.js';
import { DebugMenuVisible } from './debugMenu.js';
import { OnToggleChange } from './debugState.js';
import {
    OverlayNode,
    RefreshOverlay,
} from './labelLayer.js';

const { overlay } = debug;
let queued = false;

function queueRefresh()
{
    if (queued)
    {
        return;
    }
    queued = true;
    requestAnimationFrame(() =>
    {
        queued = false;
        RefreshOverlay();
    });
}

function watchLayout(frame)
{
    const watcher = new MutationObserver((records) =>
    {
        const outside = records.some((record) => !OverlayNode()?.contains(record.target));
        if (outside)
        {
            queueRefresh();
        }
    });
    watcher.observe(frame, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: overlay.watchedAttributes,
    });
    window.addEventListener(overlay.events.resize, queueRefresh);
    frame.addEventListener(overlay.events.scroll, queueRefresh, true);
}

/** Installs the Debug tools; call once the frame exists. */
export function InstallDebug()
{
    InstallDebugOutput();
    if (!DebugMenuVisible())
    {
        return;
    }
    watchLayout(KitFrame());
    OnToggleChange(queueRefresh);
    queueRefresh();
}
