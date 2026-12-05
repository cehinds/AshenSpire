// Following a splitter drag on the document: moves, release, and the two ways to give up.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { MutatePanels } from './panelsStore.js';

const { classes, events } = dragConfig;
const KEEP_PANELS = () => undefined;

/** Listens for a drag's moves and release; pointercancel or Escape calls onCancel, no commit. */
export function TrackDrag(onMove, onUp, onCancel)
{
    const stop = () =>
    {
        document.removeEventListener(events.pointerMove, onMove);
        document.removeEventListener(events.pointerUp, release);
        document.removeEventListener(events.pointerCancel, cancel);
        document.removeEventListener(events.keyDown, cancel);
    };
    const release = () =>
    {
        stop();
        onUp();
    };
    const cancel = (event) =>
    {
        if (event.type === events.keyDown && event.key !== events.escape)
        {
            return;
        }
        stop();
        onCancel();
    };
    document.addEventListener(events.pointerMove, onMove);
    document.addEventListener(events.pointerUp, release);
    document.addEventListener(events.pointerCancel, cancel);
    document.addEventListener(events.keyDown, cancel);
}

/** A cancelled drag drops its preview: the handle clears and the saved panels are redrawn. */
export function CancelDrag(handle)
{
    handle.classList.remove(classes.dragging, classes.snapped, classes.willCollapse);
    MutatePanels(KEEP_PANELS);
}
