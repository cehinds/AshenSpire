// Peek JSON: a record's JSON in a popup beside the tile, editable, with Apply and Revert. It edits
// the same unapplied text the Code view keeps for the record, so both show one draft.
import nav from '../config/nav.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { Toast } from '../../toast.js';
import {
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { ApplyEdit, RevertEdit } from '../code/codeApply.js';
import { MayApplyEdits } from '../code/codeConflict.js';
import { DocumentOf } from '../code/codeDocuments.js';
import { LoadShown, NeedsRefresh, RecordEdit } from '../code/codeEditorModel.js';
import {
    BaseOf,
    DraftOf,
    EmitCodeChange,
    OnDraftChange,
} from '../code/codeState.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { FindRecord, RecordName } from '../kinds/kindRecords.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { NavAnchor } from './navAnchor.js';
import { RecordFile } from './navCode.js';
import { OpenNavPopup } from './navPopup.js';

const { classes } = nav.popup;
const TEXT_ROOT = `${nav.textRoot}.peek`;
const TOAST_ROOT = `${nav.textRoot}.toasts`;
const NO_DRAFT = null;
const START_CARET = 0;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function button(className, key, run)
{
    const control = El(DomTag.Button, `${classes.button} ${className}`, words(key));
    control.type = DomTag.Button;
    control.title = words(`${key}Tip`);
    control.addEventListener(DomEvent.Click, run);
    return control;
}

function problemWords(result)
{
    const key = result.line
        ? 'problem'
        : 'problemNoLine';
    return words(key, {
        line: result.line,
        message: result.problem,
    });
}

function isApplyKey(event)
{
    return event.key === KeyName.Enter && (event.ctrlKey || event.metaKey);
}

/**
 * Applies the peek's text unless the record changed since the edits began and the person chose
 * not to overwrite it (the Code editor's Overwrite / Reload / Cancel). { refused: true } then.
 */
export async function ApplyPeekEdit(file, recordDocument, text, mayApply = MayApplyEdits)
{
    // Edits whose base is gone (another view applied or reverted them) must not be applied.
    const baseGone = BaseOf(file.path) === undefined && text !== recordDocument.text;
    if (baseGone || !(await mayApply(file)))
    {
        return { refused: true };
    }
    return ApplyEdit(file, recordDocument, text);
}

// One open peek: the text area, the notice line and what each button does to the shared draft.
class PeekSession
{
    constructor(file, name)
    {
        this.file = file;
        this.notice = El(DomTag.Span, classes.notice);
        this.area = El(DomTag.TextArea, classes.editor);
        this.area.spellcheck = false;
        this.area.rows = nav.popup.editorRows;
        this.area.readOnly = !this.recordDocument.writable;
        this.area.setAttribute(kit.menu.ariaLabelAttribute, words('editorLabel', { name }));
        this.area.addEventListener(DomEvent.Input, () => this.OnInput());
        this.area.addEventListener(DomEvent.KeyDown, event => this.OnKeyDown(event));
        const stopDraft = OnDraftChange((path, text) => this.OnDraftChanged(path, text));
        const stopContent = OnStudioEvent(StudioEventNames.content, () => this.OnRecordChanged());
        const stopHistory = OnStudioEvent(StudioEventNames.history, () => this.OnRecordChanged());
        this.stopWatching = () =>
        {
            stopDraft();
            stopContent();
            stopHistory();
        };
        this.Show();
    }

    // The Code view changed this file's draft: show the same text, so there is one draft.
    OnDraftChanged(path, text)
    {
        if (path !== this.file.path)
        {
            return;
        }
        if (text === null)
        {
            this.Show();
            return;
        }
        if (this.area.value !== text)
        {
            this.area.value = text;
            this.notice.textContent = words('edited');
        }
    }

    Close()
    {
        this.stopWatching();
    }

    // Every read goes to the committed document, so a Code apply or an Inspector edit shows here.
    get recordDocument()
    {
        return DocumentOf(this.file);
    }

    Show()
    {
        this.shown = LoadShown(this.file);
        this.area.value = this.shown.text;
        this.notice.textContent = DraftOf(this.file.path) === undefined
            ? this.shown.document.notice
            : words('edited');
    }

    // The record changed (an Inspector edit, an undo): with no draft this view reloads.
    OnRecordChanged()
    {
        if (NeedsRefresh(this.file, this.shown))
        {
            this.Show();
        }
    }

    OnInput()
    {
        RecordEdit(this.file, this.shown, this.area.value);
        this.notice.textContent = words('edited');
    }

    OnKeyDown(event)
    {
        if (isApplyKey(event) && this.recordDocument.writable)
        {
            event.preventDefault();
            this.Apply();
        }
    }

    async Apply()
    {
        const result = await ApplyPeekEdit(
            this.file,
            DocumentOf(this.file),
            this.area.value,
        );
        if (result.refused)
        {
            this.Show();
            this.notice.textContent = words('refused');
            return;
        }
        if (!result.ok)
        {
            this.notice.textContent = problemWords(result);
            return;
        }
        Toast(words('applied', { name: result.name }));
        EmitCodeChange();
        this.Show();
    }

    Revert()
    {
        RevertEdit(this.file);
        EmitCodeChange();
        this.Show();
    }

    // Focus at the top, so the first line shows.
    Focus()
    {
        this.area.focus({ preventScroll: true });
        this.area.setSelectionRange(START_CARET, START_CARET);
        this.area.scrollTop = START_CARET;
    }

    Foot()
    {
        const foot = El(DomTag.Div);
        foot.append(this.notice, El(DomTag.Span, classes.grow));
        if (this.recordDocument.writable)
        {
            foot.append(
                button('', 'revert', () => this.Revert()),
                button(classes.primary, 'apply', () => this.Apply()),
            );
        }
        return foot;
    }
}

/** Opens the record's JSON in a popup; false when the record has no JSON file. */
export function PeekRecordJson(kindId, id, tile)
{
    const file = RecordFile(kindId, id);
    const name = RecordName(kindId, id);
    if (!file || !FindRecord(kindId, id))
    {
        WorkspaceToast(StudioText(`${TOAST_ROOT}.noJson`, { name }), null);
        return false;
    }
    const session = new PeekSession(file, name);
    OpenNavPopup({
        title: words('title', { name }),
        anchor: NavAnchor(tile),
        body: session.area,
        foot: session.Foot(),
        onClose: () => session.Close(),
    });
    session.Focus();
    return true;
}
