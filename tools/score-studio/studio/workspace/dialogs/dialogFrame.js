// Puts every modal Studio <dialog> into the mockup's modal look on the workspace page: the dialog
// element becomes the backdrop, its form the panel, its buttons the mockup's buttons. The old
// content keeps working; everything added here is taken off again when the dialog closes.
import dialogs from '../config/dialogs.json' with { type: 'json' };
import { IsWorkspaceOn } from '../kit/kitHost.js';
import {
    AddMissingClasses,
    RestoreClasses,
    RestoreInlineStyle,
    SetInlineStyle,
    SwapClasses,
} from './dialogMarkup.js';

const { events } = dialogs;
const framed = new WeakMap();
let installed = false;

function sizeStyleOf(dialog)
{
    const match = dialogs.sizes.list.find((size) => dialog.matches(size.selector));
    return match?.style ?? {};
}

function mapInnerClasses(dialog)
{
    const added = [];
    dialogs.mappedClasses.list.forEach((mapping) =>
    {
        dialog.querySelectorAll(mapping.selector).forEach((element) =>
        {
            added.push({
                element,
                change: SwapClasses(element, mapping.add, mapping.remove),
                style: SetInlineStyle(element, mapping.style ?? {}),
            });
        });
    });
    return added;
}

function isFramable(dialog)
{
    return !framed.has(dialog)
        && dialog.open
        && dialog.firstElementChild !== null
        && dialog.matches(events.modalPseudo)
        && !dialog.matches(dialogs.skipSelector);
}

/** Gives one open modal dialog the mockup's frame. Returns false when it is not framable. */
export function FrameDialog(dialog)
{
    if (!isFramable(dialog))
    {
        return false;
    }
    const box = dialog.firstElementChild;
    framed.set(dialog, {
        box,
        backdropClasses: AddMissingClasses(dialog, dialogs.backdropClasses),
        backdropStyle: SetInlineStyle(dialog, dialogs.backdropStyle),
        boxClasses: AddMissingClasses(box, dialogs.boxClasses),
        boxStyle: SetInlineStyle(box, {
            ...dialogs.boxStyle,
            ...sizeStyleOf(dialog),
        }),
        inner: mapInnerClasses(dialog),
    });
    return true;
}

/** Takes the frame off a dialog that closed. */
export function UnframeDialog(dialog)
{
    const record = framed.get(dialog);
    if (!record)
    {
        return false;
    }
    framed.delete(dialog);
    dialog.classList.remove(...record.backdropClasses);
    record.box.classList.remove(...record.boxClasses);
    [...record.inner].reverse().forEach(({ element, change, style }) =>
    {
        RestoreClasses(element, change);
        RestoreInlineStyle(element, style);
    });
    RestoreInlineStyle(dialog, record.backdropStyle);
    RestoreInlineStyle(record.box, record.boxStyle);
    return true;
}

function onBackdropClick(event)
{
    const dialog = event.target;
    const isFramedDialog = dialog.tagName === dialogs.tagName && framed.has(dialog);
    if (dialogs.closeOnBackdrop && isFramedDialog)
    {
        dialog.close();
    }
}

function onDialogMutation(mutations)
{
    mutations.forEach((mutation) =>
    {
        const dialog = mutation.target;
        if (dialog.tagName !== dialogs.tagName)
        {
            return;
        }
        if (dialog.open)
        {
            FrameDialog(dialog);
            return;
        }
        UnframeDialog(dialog);
    });
}

/** Watches the page for dialogs opening and closing. Does nothing off the workspace page. */
export function InstallDialogFrame()
{
    if (installed || typeof document === 'undefined' || !IsWorkspaceOn())
    {
        return false;
    }
    installed = true;
    new MutationObserver(onDialogMutation).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: [events.openAttribute],
    });
    document.addEventListener(events.click, onBackdropClick);
    return true;
}
