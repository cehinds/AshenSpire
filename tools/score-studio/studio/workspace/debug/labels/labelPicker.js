// Pick a label: while the toggle is on, the part under the pointer is outlined with its code and
// path, and a click copies its reference instead of doing what the part does. Esc ends it.
import debug from '../../config/debug.json' with { type: 'json' };
import { StudioText } from '../../../../studioText.js';
import { El, Pixels } from '../../kit/el.js';
import { KitFrame, KitZoom } from '../../kit/kitHost.js';
import { SetToggle } from '../debugState.js';
import {
    LabelAt,
    LabelPath,
} from '../labelModel.js';
import { CopyReference } from './labelCopy.js';
import { DomEvent, DomTag } from '../../../kit/dom.js';

const { picker } = debug;
const { classes } = picker;
const TEXT_ROOT = 'workspaceDebug.labels.pick';
const TOGGLE_ID = 'pickLabel';
const CAPTURE = true;
const state = {
    box: null,
    tip: null,
    entry: null,
    on: false,
};

function entryUnder(target)
{
    if (!target?.closest)
    {
        return null;
    }
    return target.closest(debug.overlay.labelSelector)?.entry ?? LabelAt(target);
}

function frameSpot(box, frameBox, zoom)
{
    return {
        left: (box.left - frameBox.left) / zoom,
        top: (box.top - frameBox.top) / zoom,
        width: box.width / zoom,
        height: box.height / zoom,
    };
}

function placeBox(node)
{
    const frameBox = KitFrame().getBoundingClientRect();
    const spot = frameSpot(node.getBoundingClientRect(), frameBox, KitZoom());
    state.box.style.left = Pixels(spot.left);
    state.box.style.top = Pixels(spot.top);
    state.box.style.width = Pixels(spot.width);
    state.box.style.height = Pixels(spot.height);
}

function placeTip(event, entry)
{
    const frameBox = KitFrame().getBoundingClientRect();
    const zoom = KitZoom();
    state.tip.replaceChildren(
        El(DomTag.Div, '', StudioText(`${TEXT_ROOT}.tip`, {
            code: entry.code,
            name: entry.name,
        })),
        El(DomTag.Div, '', LabelPath(entry)),
    );
    state.tip.style.left = Pixels((event.clientX - frameBox.left) / zoom + picker.tipOffsetPx);
    state.tip.style.top = Pixels((event.clientY - frameBox.top) / zoom + picker.tipOffsetPx);
}

function onMove(event)
{
    const entry = entryUnder(event.target);
    state.entry = entry;
    state.box.hidden = !entry?.node;
    state.tip.hidden = !entry;
    if (!entry)
    {
        return;
    }
    if (entry.node)
    {
        placeBox(entry.node);
    }
    placeTip(event, entry);
}

function onClick(event)
{
    const entry = entryUnder(event.target);
    if (!entry)
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    CopyReference(entry);
}

function onKey(event)
{
    if (event.key === picker.endKey)
    {
        SetToggle(TOGGLE_ID, false);
    }
}

function build()
{
    state.box = El(DomTag.Div, classes.box);
    state.tip = El(DomTag.Div, classes.tip);
    state.box.hidden = true;
    state.tip.hidden = true;
    KitFrame().append(state.box, state.tip);
}

/** Starts or ends the picker to match the toggle; safe to call with the state it is in. */
export function SetPicker(on)
{
    if (on === state.on)
    {
        return;
    }
    state.on = on;
    const action = on
        ? 'addEventListener'
        : 'removeEventListener';
    document[action](DomEvent.MouseMove, onMove, CAPTURE);
    document[action](DomEvent.Click, onClick, CAPTURE);
    document[action](DomEvent.KeyDown, onKey, CAPTURE);
    if (on)
    {
        build();
        return;
    }
    state.box?.remove();
    state.tip?.remove();
}
