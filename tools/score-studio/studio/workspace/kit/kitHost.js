// What the kit needs from the page around it: the frame it draws in and a few hooks the
// workspace sets once. Nothing here knows what a pane or a gallery is.
import workspaceConfig from '../config/workspace.json' with { type: 'json' };

const DEFAULT_ZOOM = 1;
const NO_TIP = '';
const settings = {
    frame: null,
    zoomFactor: () => DEFAULT_ZOOM,
    labelTip: () => NO_TIP,
    afterFold: () => undefined,
    toastsEnabled: true,
    foldedKeys: new Set(),
};
const clickGuard = { suppressed: false };

/** Replaces any of the kit's settings: frame, zoomFactor, labelTip, afterFold, toastsEnabled. */
export function ConfigureKit(changes)
{
    Object.assign(settings, changes);
}

/** The element menus, toasts and dialogs are drawn in. */
export function KitFrame()
{
    return settings.frame ?? document.getElementById(workspaceConfig.frameId);
}

/** True while the page holds the workspace frame. */
export function IsWorkspaceOn()
{
    return document.getElementById(workspaceConfig.frameId) !== null;
}

/** The page zoom the frame is scaled by (1 when none is set). */
export function KitZoom()
{
    return settings.zoomFactor() || DEFAULT_ZOOM;
}

/** The tip for a bare label, from the workspace's tip table. */
export function LabelTip(label)
{
    return settings.labelTip(label) || '';
}

/** The tip of a menu entry: its own, or the one the workspace knows for its label. */
export function EntryTip(entry)
{
    return entry.tip || LabelTip(entry.label);
}

/** Runs after any fold changes, so the page can re-place what depends on it. */
export function AfterFold()
{
    settings.afterFold();
}

/** False when the user turned toasts off. */
export function ToastsEnabled()
{
    return settings.toastsEnabled !== false;
}

/** The set of fold keys that are folded; the panels store swaps in its own. */
export function FoldedKeys()
{
    return settings.foldedKeys;
}

/** Marks the next click as the end of a drag, so it is ignored. */
export function SuppressNextClick()
{
    clickGuard.suppressed = true;
}

/** Clears the click guard. */
export function ReleaseClickGuard()
{
    clickGuard.suppressed = false;
}

/** True while the next click should be ignored. */
export function IsClickSuppressed()
{
    return clickGuard.suppressed;
}
