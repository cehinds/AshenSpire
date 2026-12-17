// Click-to-fold on a pane head, which never fires for a press that began on one of its controls.
import { DomEvent } from '../../kit/dom.js';

/**
 * Folds on a click of the bare head. A press that starts on a control (a name field, say) never
 * folds, even when a drag-select ends on the bare head, where the browser aims the click.
 */
export function BindHeadFold(head, controlSelector, onFold)
{
    let pressedOnControl = false;
    head.addEventListener(
        DomEvent.PointerDown,
        (event) =>
        {
            pressedOnControl = Boolean(event.target.closest(controlSelector));
        },
        true,
    );
    head.addEventListener(DomEvent.Click, (event) =>
    {
        const onControl = Boolean(event.target.closest(controlSelector));
        const startedOnControl = pressedOnControl;
        pressedOnControl = false;
        if (onControl || startedOnControl)
        {
            return;
        }
        onFold();
    });
}
