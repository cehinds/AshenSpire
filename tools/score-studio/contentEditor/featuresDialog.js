// The modal shown before a switch turns other features off with it: it lists them, and resolves
// true to go ahead or false to keep everything on.
import { StudioText } from '../studioText.js';
import {
    Button,
    El,
} from './dom.js';
import {
    DomEvent,
    DomTag,
} from '../studio/kit/dom.js';

/**
 * Asks to turn a feature off along with the features that need it.
 * @param {object} settings features.json: its classes and text keys.
 * @param {{ name: string, followNames: string[] }} request The switch request.
 * @returns {Promise<boolean>} True only when the owner picks to go ahead.
 */
export function AskSwitchOff(settings, request)
{
    const { classes, text } = settings;
    const named = { name: request.name };

    return new Promise((resolve) =>
    {
        let confirmed = false;
        const finish = (value) =>
        {
            return () =>
            {
                confirmed = value;
                dialog.close();
            };
        };
        const items = request.followNames.map((name) =>
        {
            return El(DomTag.ListItem, { text: StudioText(text.confirmItem, { name }) });
        });
        const dialog = El(
            DomTag.Dialog,
            { className: classes.dialog },
            [
                El(DomTag.Heading3, { text: StudioText(text.confirmTitle, named) }),
                El(DomTag.Paragraph, { text: StudioText(text.confirmBody, named) }),
                El(DomTag.UnorderedList, { className: classes.dialogList }, items),
                El(DomTag.Div, { className: classes.dialogActions }, [
                    Button(StudioText(text.confirmCancel), classes.button, finish(false)),
                    Button(StudioText(text.confirmOk), classes.primaryButton, finish(true)),
                ]),
            ],
        );
        dialog.addEventListener(DomEvent.Close, () =>
        {
            dialog.remove();
            resolve(confirmed);
        });
        document.body.append(dialog);
        dialog.showModal();
    });
}
