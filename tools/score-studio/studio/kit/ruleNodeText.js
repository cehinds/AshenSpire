// "Edit as text" on one row of a rule: the row (and for an IF row the group it opens) is swapped
// for one text box. While typing, the rule's own text line previews the result and a text that
// does not read shows its error under the box. Enter or leaving the box applies; Esc puts the
// rows back. The caller says how to read the text (evaluate) and what applying does (onApply).
import rbConfig from './ruleBuilder.json' with { type: 'json' };
import { AttachCaretSuggest } from './components/formulaSuggest.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from './dom.js';

const {
    classes,
    events,
    labels,
} = rbConfig;
const EMPTY = '';

function preview(editor, text)
{
    editor.dispatchEvent(new CustomEvent(events.preview, {
        bubbles: true,
        detail: { text },
    }));
}

/**
 * Opens the text box in place of hiddenRows. evaluate(text) answers { ok: true, sentence } or
 * { ok: false, message }; onApply(text) runs for text that reads and differs from the start.
 */
export function StartNodeText({
    doc,
    hiddenRows,
    text,
    suggest,
    evaluate,
    onApply,
})
{
    const editor = doc.createElement(DomTag.Div);
    editor.className = [classes.row, classes.rowText].join(rbConfig.classJoin);
    const field = doc.createElement(DomTag.TextArea);
    field.className = classes.textField;
    field.rows = rbConfig.textRows;
    field.value = text;
    field.setAttribute(DomAttr.ariaLabel, labels.editAsTextAria);
    const error = doc.createElement(DomTag.Div);
    error.className = classes.textError;
    editor.append(field, error);
    let done = false;
    const finish = () =>
    {
        done = true;
        editor.remove();
        hiddenRows.forEach(row =>
        {
            row.hidden = false;
        });
        preview(hiddenRows[0], null);
    };
    const show = result =>
    {
        field.classList.toggle(classes.invalid, !result.ok);
        error.textContent = result.ok
            ? EMPTY
            : result.message;
        preview(editor, result.ok
            ? result.sentence
            : null);
    };
    const commit = () =>
    {
        if (done)
        {
            return;
        }
        if (field.value === text)
        {
            finish();
            return;
        }
        const result = evaluate(field.value);
        show(result);
        if (result.ok)
        {
            finish();
            onApply(field.value);
        }
    };
    hiddenRows[0].before(editor);
    hiddenRows.forEach(row =>
    {
        row.hidden = true;
    });
    AttachCaretSuggest({
        input: field,
        host: editor,
        suggest,
    });
    field.addEventListener(DomEvent.Input, () => show(evaluate(field.value)));
    field.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === KeyName.Enter && !event.shiftKey)
        {
            event.preventDefault();
            commit();
        }
        if (event.key === KeyName.Escape)
        {
            finish();
        }
    });
    field.addEventListener(DomEvent.Blur, commit);
    field.focus();
}
