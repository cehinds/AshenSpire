// A disabled button takes no click, so a click on it would say nothing. The button lets the click
// through to its row cell, and the cell answers with the reason the button is off.
import inspector from '../config/inspector.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { WorkspaceToast } from '../kit/toast.js';

const { disabledPointerEvents } = inspector.studioSections;

/** Disables the button and toasts the reason when its cell is clicked. */
export function ExplainWhenDisabled(button, cell, reason)
{
    button.disabled = true;
    button.style.pointerEvents = disabledPointerEvents;
    cell.title = reason;
    cell.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target !== cell)
        {
            return;
        }
        WorkspaceToast(reason, null);
    });
}
