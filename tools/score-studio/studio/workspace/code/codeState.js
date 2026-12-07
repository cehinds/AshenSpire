// What the Code view has open: its tabs, the one that shows, the edits not applied yet and the
// problem each file last had. No DOM, so the explorer and the view share it and a test can drive it.
const NOT_FOUND = -1;
const ONE = 1;
const FIRST = 0;

const listeners = new Set();
const draftListeners = new Set();
const code = {
    tabs: [],
    active: null,
    drafts: new Map(),
    bases: new Map(),
    problems: new Map(),
    preview: null,
};

/** Calls the listener after the tabs, the edits or the problems change; returns its stopper. */
export function OnCodeChange(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Calls the listener (path, text) whenever a file's unapplied text changes (null: dropped). */
export function OnDraftChange(listener)
{
    draftListeners.add(listener);
    return () => draftListeners.delete(listener);
}

function emitDraftChange(path, text)
{
    for (const listener of [...draftListeners])
    {
        listener(path, text);
    }
}

/** Tells the listeners that the Code view's state changed. */
export function EmitCodeChange()
{
    for (const listener of [...listeners])
    {
        listener();
    }
}

/** The open files (the explorer's file records), in tab order. */
export function OpenTabs()
{
    return [...code.tabs];
}

/** The open file that shows, or null. */
export function ActiveTab()
{
    return code.tabs.find((tab) => tab.path === code.active) || null;
}

/** The path of the file that shows, or null. */
export function ActivePath()
{
    return ActiveTab()?.path ?? null;
}

/**
 * Opens the file in a tab (once) and shows it. A preview opens in the one preview tab, which it
 * replaces; a file already open keeps its tab, pinned or not. A background tab is added without
 * taking the editor from the file that shows.
 */
export function OpenTab(file, { preview = false, background = false } = {})
{
    if (!code.tabs.some((tab) => tab.path === file.path))
    {
        placeTab(file, preview);
    }
    if (!background || code.active === null)
    {
        code.active = file.path;
    }
    EmitCodeChange();
}

// A file with edits not applied (a Peek's draft, say) never opens as a preview, and a preview
// with edits is never replaced, so no tab swap can drop them.
function placeTab(file, wantsPreview)
{
    const preview = wantsPreview && !code.drafts.has(file.path);
    const previewAt = code.tabs.findIndex((tab) => tab.path === code.preview);
    const replaceable = previewAt !== NOT_FOUND && !code.drafts.has(code.preview);
    if (preview && replaceable)
    {
        dropTabState(code.preview);
        code.tabs.splice(previewAt, ONE, file);
    }
    else
    {
        code.tabs.push(file);
    }
    code.preview = preview
        ? file.path
        : code.preview;
}

// Dropping a tab's edits tells every other editor of the file, so none keeps the discarded text.
function dropTabState(path)
{
    const hadDraft = code.drafts.has(path);
    code.drafts.delete(path);
    code.bases.delete(path);
    code.problems.delete(path);
    if (hadDraft)
    {
        emitDraftChange(path, null);
    }
}

/** The path of the preview tab (shown in italics; the next preview replaces it), or null. */
export function PreviewPath()
{
    return code.preview;
}

/** True for the preview tab. */
export function IsPreview(path)
{
    return code.preview === path;
}

/** Turns the preview tab into an ordinary tab, so a later preview opens beside it. */
export function PinTab(path)
{
    if (code.preview !== path)
    {
        return;
    }
    code.preview = null;
    EmitCodeChange();
}

/** Shows an open tab. */
export function ActivateTab(path)
{
    if (code.active === path)
    {
        return;
    }
    code.active = path;
    EmitCodeChange();
}

/** Moves the tab at index `from` to index `to`, keeping active/preview/draft state intact. */
export function MoveTab(from, to)
{
    const last = code.tabs.length - ONE;
    if (from < FIRST || from > last || to < FIRST || to > last || from === to)
    {
        return false;
    }
    const [moved] = code.tabs.splice(from, ONE);
    code.tabs.splice(to, FIRST, moved);
    EmitCodeChange();
    return true;
}

/** Moves the tab with `fromPath` to the slot currently held by `toPath`. */
export function MoveTabByPath(fromPath, toPath)
{
    const from = code.tabs.findIndex((tab) => tab.path === fromPath);
    const to = code.tabs.findIndex((tab) => tab.path === toPath);
    if (from === NOT_FOUND || to === NOT_FOUND)
    {
        return false;
    }
    return MoveTab(from, to);
}

/** Closes the tab with its edits and problem; the tab next to it shows when it was active. */
export function CloseTab(path)
{
    const at = code.tabs.findIndex((tab) => tab.path === path);
    if (at === NOT_FOUND)
    {
        return;
    }
    code.tabs.splice(at, ONE);
    dropTabState(path);
    if (code.preview === path)
    {
        code.preview = null;
    }
    if (code.active === path)
    {
        const next = code.tabs[Math.min(at, code.tabs.length - ONE)];
        code.active = next?.path ?? null;
    }
    EmitCodeChange();
}

/** The edited text of a file, or undefined when it has no edits. */
export function DraftOf(path)
{
    return code.drafts.get(path);
}

/** True while the file has edits that are not applied. */
export function IsDirty(path)
{
    return code.drafts.has(path);
}

/** Keeps the edited text, or drops the edits when the text is null. */
export function SetDraft(path, text)
{
    if (text === null)
    {
        code.drafts.delete(path);
        code.bases.delete(path);
        emitDraftChange(path, null);
        return;
    }
    code.drafts.set(path, text);
    emitDraftChange(path, text);
    if (code.preview === path)
    {
        code.preview = null;
    }
}

/** Keeps the record's text the first edit started from (once per draft). */
export function KeepBase(path, text)
{
    if (!code.bases.has(path))
    {
        code.bases.set(path, text);
    }
}

/** The record's text the edits started from, or undefined when the file has no edits. */
export function BaseOf(path)
{
    return code.bases.get(path);
}

/** The file's last problem { line, message }, or undefined. */
export function ProblemOf(path)
{
    return code.problems.get(path);
}

/** Keeps the file's problem, or clears it when the problem is null. */
export function SetProblem(path, problem)
{
    if (problem === null)
    {
        code.problems.delete(path);
        return;
    }
    code.problems.set(path, problem);
}

/** True when any open file has edits not applied. */
export function AnyDirty()
{
    return code.drafts.size > FIRST;
}

/** Test seam: forget everything. */
export function ResetCodeState()
{
    code.tabs.length = FIRST;
    code.active = null;
    code.drafts.clear();
    code.bases.clear();
    code.problems.clear();
    code.preview = null;
}
