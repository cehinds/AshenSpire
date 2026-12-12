// Marquee select for the card faces with Selecto: drag on empty space and the parts the box
// touches are selected. Shift adds to the selection, Ctrl or Cmd removes from it.
import {
    AllFaceParts,
    ApplyFaceSelection,
    FaceEntryOf,
    PartAtPoint,
} from './faceSelection.js';
import { SelectModes } from './selectionModes.js';
import { LoadVendor } from './vendorLoader.js';
import config from './faceSelecto.json' with { type: 'json' };

let selecto = null;

function hostElements()
{
    return [...document.querySelectorAll(config.hosts.join(config.hostSeparator))];
}

function partElements()
{
    return hostElements().flatMap((host) => [...host.querySelectorAll(config.faceSelector)]
        .flatMap((face) => AllFaceParts()
            .flatMap((part) => [...face.querySelectorAll(part.selector)]
                .map((element) => ({
                    part,
                    element,
                })))));
}

function modeFor(event)
{
    const held = (keys) => keys.some((key) => event[key]);
    if (held(config.modifiers.add))
    {
        return SelectModes.add;
    }
    return held(config.modifiers.remove)
        ? SelectModes.remove
        : SelectModes.replace;
}

function canStart(event)
{
    const { target } = event.inputEvent;
    if (event.inputEvent.button !== config.primaryButton || target.closest?.(config.ignoreSelector))
    {
        return false;
    }
    const inHost = hostElements().some((host) => host.contains(target));
    return inHost && !PartAtPoint(event.inputEvent.clientX, event.inputEvent.clientY);
}

function onSelectEnd(event)
{
    const found = partElements();
    const entries = event.selected
        .map((element) => found.find((item) => item.element === element))
        .filter(Boolean)
        .map((item) => FaceEntryOf(item.part, item.element));
    ApplyFaceSelection(entries, modeFor(event.inputEvent ?? {}));
}

async function build()
{
    const Library = await LoadVendor(config.library);
    selecto?.destroy();
    selecto = new Library({
        ...config.options,
        dragContainer: document.body,
        selectableTargets: partElements().map((item) => item.element),
    });
    selecto.on(config.events.dragStart, (event) =>
    {
        if (!canStart(event))
        {
            event.stop();
        }
    });
    selecto.on(config.events.selectEnd, onSelectEnd);
}

/** Starts Selecto; its target list is refreshed each time a gesture could begin. */
export function InstallFaceSelecto()
{
    build();
    document.addEventListener(config.events.down, () =>
    {
        selecto?.setSelectedTargets([]);
        selecto && (selecto.selectableTargets = partElements().map((item) => item.element));
    }, true);
}
