// Asks in a modal before a destructive menu action runs. The words are studioText keys named in
// the config ({ title, text, confirm }); the card or item name fills {name}.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { Modal } from '../kit/modal.js';

const { confirmNameToken } = inspector.menu;

/** Resolves true when the modal is confirmed, false when it is cancelled. */
export async function AskConfirm(keys, name)
{
    const tokens = { [confirmNameToken]: name };
    const answer = await Modal({
        title: StudioText(keys.title, tokens),
        text: StudioText(keys.text, tokens),
        confirm: StudioText(keys.confirm),
        danger: true,
    });
    return Boolean(answer);
}

/** The run function wrapped so it only runs after the modal is confirmed. */
export function RunAfterConfirm(keys, name, run)
{
    return async () =>
    {
        if (await AskConfirm(keys, name))
        {
            run();
        }
    };
}
