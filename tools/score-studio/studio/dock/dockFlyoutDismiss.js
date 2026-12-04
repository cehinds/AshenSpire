// Closes the auto hide flyout on a press outside it or on Escape, unless something else owns
// the event: it was already handled, or a dialog is open. Returns the function that stops.
import workspace from './dockWorkspace.json' with { type: 'json' };

const DOM = workspace.dom;
const FLYOUT = workspace.flyout;
const CAPTURE = true;

function isOwnedByAnother(event)
{
    return event.defaultPrevented || document.querySelector(workspace.openDialogSelector) !== null;
}

function isInsideFlyout(renderer, flyout, target)
{
    const zone = flyout.Zone;
    if (!zone)
    {
        return false;
    }
    return renderer.ZoneElement(zone).contains(target)
        || renderer.EdgeElement(zone).contains(target);
}

export function BindFlyoutDismiss({ renderer, flyout, actions })
{
    const onPress = (event) =>
    {
        const isOutside = flyout.IsOpen && !isInsideFlyout(renderer, flyout, event.target);
        if (isOutside && !isOwnedByAnother(event))
        {
            actions.CloseFlyout();
        }
    };
    const onKey = (event) =>
    {
        if (FLYOUT.closeKeys.includes(event.key) && !isOwnedByAnother(event))
        {
            actions.CloseFlyout();
        }
    };
    document.addEventListener(DOM.events.pointerDown, onPress, CAPTURE);
    document.addEventListener(DOM.events.keyDown, onKey, CAPTURE);
    return () =>
    {
        document.removeEventListener(DOM.events.pointerDown, onPress, CAPTURE);
        document.removeEventListener(DOM.events.keyDown, onKey, CAPTURE);
    };
}
