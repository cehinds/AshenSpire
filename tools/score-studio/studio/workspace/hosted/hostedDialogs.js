// Studio's <dialog> elements wait inside the hidden legacy container, where they cannot show.
// They move to the body (still closed, found by the same ids) so a menu or button can open them.
import hosted from '../config/hosted.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };

const { selectors, dialogs } = hosted;

/** Moves every dialog out of the legacy container to the body; returns how many moved. */
export function MoveDialogsToBody()
{
    const legacy = document.getElementById(workspace.legacyId);
    if (!legacy)
    {
        return 0;
    }
    const parked = [...legacy.querySelectorAll(selectors.dialog)];
    parked.forEach((dialog) =>
    {
        dialog.setAttribute(dialogs.hostAttribute, '');
        document.body.append(dialog);
    });
    return parked.length;
}
