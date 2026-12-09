// Following a splitter drag on the document: moves, release, and the two ways to give up.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { MutatePanels } from './panelsStore.js';
import { DomEvent, KeyName } from '../../kit/dom.js';

const { classes } = dragConfig;
const KEEP_PANELS = () => undefined;

/** Listens for a drag's moves and release; pointercancel or Escape calls onCancel, no commit. */
export function TrackDrag(onMove, onUp, onCancel)
{
    const stop = () =>
    {
        document.removeEventListener(DomEvent.PointerMove, onMove);
        document.removeEventListener(DomEvent.PointerUp, release);
        document.removeEventListener(DomEvent.PointerCancel, cancel);
        document.removeEventListener(DomEvent.KeyDown, cancel);
    };
    const release = () =>
    {
        stop();
        onUp();
    };
    const cancel = (event) =>
    {
        if (event.type === DomEvent.KeyDown && event.key !== KeyName.Escape)
        {
            return;
        }
        stop();
        onCancel();
    };
    document.addEventListener(DomEvent.PointerMove, onMove);
    document.addEventListener(DomEvent.PointerUp, release);
    document.addEventListener(DomEvent.PointerCancel, cancel);
    document.addEventListener(DomEvent.KeyDown, cancel);
}

/** A cancelled drag drops its preview: the handle clears and the saved panels are redrawn. */
export function CancelDrag(handle)
{
    handle.classList.remove(classes.dragging, classes.snapped, classes.willCollapse);
    MutatePanels(KEEP_PANELS);
}
