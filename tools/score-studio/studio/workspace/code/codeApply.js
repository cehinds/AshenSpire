// Apply and Revert for the Code view: the check runs first, a file that fails keeps its edits and
// its problem, and one that applies loses both. Supports sync record edits and async file saves.
import { StudioText } from '../../../studioText.js';
import { ApplyText, JsonProblem } from './codeModel.js';
import {
    BaseOf,
    DraftOf,
    SetDraft,
    SetProblem,
} from './codeState.js';

const DRAFT_CHANGED_KEY = 'workspaceExplorer.code.draftChanged';
const NO_LINE = null;

function staleDraftResult()
{
    return {
        ok: false,
        stale: true,
        problem: StudioText(DRAFT_CHANGED_KEY),
    };
}

function finishApply(file, result)
{
    if (result.ok)
    {
        SetDraft(file.path, null);
        SetProblem(file.path, null);
        return result;
    }
    if (result.problem)
    {
        SetProblem(file.path, {
            line: result.line ?? NO_LINE,
            message: result.problem,
        });
    }
    return result;
}

/**
 * Checks and applies the edited text of a file synchronously; the result is ApplyText's. Text that
 * is not the file's current draft (another view changed it) is refused with { ok: false, stale }.
 */
export function ApplyEdit(file, document, text)
{
    const draft = DraftOf(file.path);
    if (draft !== undefined && draft !== text)
    {
        return staleDraftResult();
    }
    return finishApply(file, ApplyText(document, text));
}

/**
 * Checks and applies the edited text of a file, awaiting `document.applyAsync` for repo JSON files
 * or delegating to `ApplyEdit` for synchronous Studio records.
 */
export async function ApplyEditAsync(file, document, text)
{
    if (!document?.applyAsync)
    {
        return ApplyEdit(file, document, text);
    }
    const draft = DraftOf(file.path);
    if (draft !== undefined && draft !== text)
    {
        return staleDraftResult();
    }
    if (!document.writable)
    {
        return { ok: false, problem: '', line: NO_LINE };
    }
    const broken = JsonProblem(text);
    if (broken)
    {
        return finishApply(file, {
            ok: false,
            problem: broken.message,
            line: broken.line,
        });
    }
    const saved = await document.applyAsync(text);
    return finishApply(file, {
        ok: !saved.problem,
        problem: saved.problem || '',
        line: NO_LINE,
        name: saved.name,
    });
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
