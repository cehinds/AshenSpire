// The modal shown when a drafted Game rules file changed in the game since it was edited:
// keep the draft, use the game's file, or leave the draft as it is.
import {
    Button,
    El,
} from './dom.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';

const DIALOG_TAG = 'dialog';
const HEADING_TAG = 'h3';
const PARAGRAPH_TAG = 'p';
const DIV_TAG = 'div';
const CLOSE_EVENT = 'close';

export const ConflictChoice = Object.freeze({
    keep: 'keep',
    useGame: 'useGame',
    cancel: 'cancel',
});

/** Asks about `path`; resolves to a ConflictChoice (a dismissed dialog is a cancel). */
export function AskConflictChoice(ui, path)
{
    const { text, classes } = ui;
    return new Promise(resolve =>
    {
        let choice = ConflictChoice.cancel;
        const pick = value => () =>
        {
            choice = value;
            dialog.close();
        };
        const dialog = El(
            DIALOG_TAG,
            { className: classes.conflictDialog },
            [
                El(HEADING_TAG, { text: text.conflictTitle }),
                El(PARAGRAPH_TAG, { text: FillTemplate(text.conflictBody, { path }) }),
                El(DIV_TAG, { className: classes.conflictActions }, [
                    Button(text.conflictCancel, classes.button, pick(ConflictChoice.cancel)),
                    Button(text.conflictUseGame, classes.button, pick(ConflictChoice.useGame)),
                    Button(text.conflictKeep, classes.primaryButton, pick(ConflictChoice.keep)),
                ]),
            ],
        );
        dialog.addEventListener(CLOSE_EVENT, () =>
        {
            dialog.remove();
            resolve(choice);
        });
        document.body.append(dialog);
        dialog.showModal();
    });
}
