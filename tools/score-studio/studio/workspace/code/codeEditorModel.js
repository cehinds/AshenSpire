// The one editor model every view of a file's JSON follows (the Code tab and Peek): what it shows,
// where the shown text came from (its base), how an edit is recorded and when it refreshes. The
// rules: the base is always the committed text the shown text came from; with no draft a view
// refreshes when the record changes; with a draft it keeps the draft and the conflict check
// (codeConflict.js) catches the change.
import { DocumentOf } from './codeDocuments.js';
import { JsonProblem } from './codeModel.js';
import {
    BaseOf,
    DraftOf,
    KeepBase,
    SetDraft,
    SetProblem,
} from './codeState.js';

const NO_DRAFT = null;

/** What a view shows now: { document, text (the draft, else the record), from (the record's text) }. */
export function LoadShown(file)
{
    const document = DocumentOf(file);
    return {
        document,
        text: DraftOf(file.path) ?? document.text,
        from: BaseOf(file.path) ?? document.text,
    };
}

/** True when a view showing \`shown\` must reload: it has no draft and the record changed. */
export function NeedsRefresh(file, shown)
{
    return DraftOf(file.path) === undefined && DocumentOf(file).text !== shown.document.text;
}

/** Records an edit made in a view: the base (once), the draft and the JSON problem. */
export function RecordEdit(file, shown, text)
{
    if (BaseOf(file.path) === undefined)
    {
        KeepBase(file.path, shown.document.text);
    }
    SetDraft(
        file.path,
        text === shown.document.text
            ? NO_DRAFT
            : text,
    );
    const broken = JsonProblem(text);
    SetProblem(
        file.path,
        broken && {
            line: broken.line,
            message: broken.message,
        },
    );
}
