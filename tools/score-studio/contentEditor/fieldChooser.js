// The "Choose fields" modal: one dense row per field with a tick, All and Reset on top.
// It resolves to the hidden paths the user kept, or null when cancelled.
import { Button, El } from './dom.js';
import { FillTemplate } from '../../../engine/foundation/textTemplate.js';
import { DomAttr, DomEvent, DomTag, InputType } from '../studio/kit/dom.js';

function rowFor(field, checked, classes)
{
    const box = El(DomTag.Input, { attributes: { [DomAttr.type]: InputType.checkbox } });
    box.checked = checked;
    const row = El(
        DomTag.Label,
        {
            className: classes.fieldChooserRow,
            title: field.hint || field.path,
        },
        [
            box,
            El(DomTag.Span, { text: field.label || field.path }),
        ],
    );
    return {
        row,
        box,
        path: field.path,
    };
}

/** `fields` are the section's fields and `hidden` the paths hidden now; Reset shows them all. */
export function AskVisibleFields({ ui, title, fields, hidden })
{
    const { text, classes } = ui;
    return new Promise((resolve) =>
    {
        let result = null;
        const rows = fields
            .filter((field) => field.path)
            .map((field) => rowFor(field, !hidden.has(field.path), classes));
        const setAll = (checked) => () => rows.forEach((entry) =>
        {
            entry.box.checked = checked;
        });
        const reset = () =>
        {
            result = [];
            dialog.close();
        };
        const finish = () =>
        {
            result = rows.filter((entry) => !entry.box.checked).map((entry) => entry.path);
            dialog.close();
        };
        const dialog = El(
            DomTag.Dialog,
            { className: classes.fieldChooserDialog },
            [
                El(DomTag.Heading3, { text: FillTemplate(text.chooseFieldsTitle, { title }) }),
                El(DomTag.Div, { className: classes.fieldChooserTop }, [
                    Button(text.chooseAll, classes.button, setAll(true)),
                    Button(text.chooseReset, classes.button, reset, text.chooseResetTip),
                ]),
                El(
                    DomTag.Div,
                    { className: classes.fieldChooserRows },
                    rows.map((entry) => entry.row),
                ),
                El(DomTag.Div, { className: classes.conflictActions }, [
                    Button(text.chooseCancel, classes.button, () => dialog.close()),
                    Button(text.chooseDone, classes.primaryButton, finish),
                ]),
            ],
        );
        dialog.addEventListener(DomEvent.Close, () =>
        {
            dialog.remove();
            resolve(result);
        });
        document.body.append(dialog);
        dialog.showModal();
    });
}
