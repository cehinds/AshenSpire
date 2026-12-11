// Records undo points for Game rules edits. A form commit is one point (typing in one field is
// one, however many keystrokes); a face gesture is one point from its first write to its end.
import config from './contentUndo.json' with { type: 'json' };
import { PushHistoryWith, RefreshDirtyStatus } from './history.js';
import {
    ContentEditsSnapshot,
    IsRestoringContentEdits,
    RestoreContentEdits,
} from './contentEdits.js';
import { IsTextEntry } from './shortcuts.js';
import { SaveDraft } from './draft.js';

let lastEdits = null;
let typingElement = null;
let gesture = null;
let burstTimer = null;

function nowText()
{
    return JSON.stringify(ContentEditsSnapshot());
}

function record(before, after)
{
    PushHistoryWith({ contentEdits: JSON.parse(before) });
    lastEdits = after;
    SaveDraft();
    RefreshDirtyStatus();
}

function isSameTyping()
{
    const element = document.activeElement;
    if (!IsTextEntry(element))
    {
        typingElement = null;
        return false;
    }
    const same = element === typingElement;
    typingElement = element;
    return same;
}

function onContentSync()
{
    const after = nowText();
    if (IsRestoringContentEdits() || gesture)
    {
        lastEdits ??= after;
        return;
    }
    const before = lastEdits ?? after;
    if (after === before)
    {
        lastEdits = after;
        return;
    }
    if (isSameTyping())
    {
        lastEdits = after;
        return;
    }
    record(before, after);
}

/** Makes every edit in progress count as one undo point once it ends. */
export function BeginContentGesture()
{
    if (gesture)
    {
        return;
    }
    gesture = { before: nowText() };
}

/** Ends a gesture: one undo point when it changed anything. */
export function EndContentGesture()
{
    if (!gesture)
    {
        return;
    }
    const { before } = gesture;
    gesture = null;
    clearTimeout(burstTimer);
    const after = nowText();
    if (after === before)
    {
        lastEdits = after;
        return;
    }
    record(before, after);
}

/** Drops a gesture's edits, as Escape does mid-drag. */
export function CancelContentGesture()
{
    if (!gesture)
    {
        return;
    }
    const { before } = gesture;
    gesture = null;
    clearTimeout(burstTimer);
    RestoreContentEdits(JSON.parse(before));
    lastEdits = before;
}

/** One Shift-wheel notch: a burst of notches is one gesture that ends when they stop. */
export function ContentGestureBurst()
{
    BeginContentGesture();
    clearTimeout(burstTimer);
    burstTimer = setTimeout(EndContentGesture, config.burstIdleMs);
}

function onKeydown(event)
{
    if (event.key === config.escapeKey)
    {
        CancelContentGesture();
    }
}

/** Starts recording; later calls do nothing more. */
export function InstallContentUndo()
{
    lastEdits = nowText();
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
    document.addEventListener(config.focusOutEvent, () =>
    {
        typingElement = null;
    });
    window.addEventListener(config.keyEvent, onKeydown, true);
}
