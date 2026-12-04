// Apply and Revert for the Code view: the check runs first, a file that fails keeps its edits and
// its problem, and one that applies loses both. No DOM, so a test drives it with a fake document.
import { ApplyText } from './codeModel.js';
import {
    BaseOf,
    SetDraft,
    SetProblem,
} from './codeState.js';

/** Checks and applies the edited text of a file; the result is ApplyText's. */
export function ApplyEdit(file, document, text)
{
    const result = ApplyText(document, text);
    if (result.ok)
    {
        SetDraft(file.path, null);
        SetProblem(file.path, null);
        return result;
    }
    if (result.problem)
    {
        SetProblem(file.path, {
            line: result.line,
            message: result.problem,
        });
    }
    return result;
}

/** True when the record's text is not the text the file's edits began from. */
export function IsStale(file, liveText)
{
    const base = BaseOf(file.path);
    return base !== undefined && base !== liveText;
}

/** Throws the edits and the problem of a file away, so the view shows what Studio holds. */
export function RevertEdit(file)
{
    SetDraft(file.path, null);
    SetProblem(file.path, null);
}
