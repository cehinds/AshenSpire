// Records undo points for Game rules edits. A form commit is one point (typing in one field is
// one, however many keystrokes); a face gesture is one point from its first write to its end.
import config from './contentUndo.json' with { type: 'json' };
import { PushHistoryWith, RefreshDirtyStatus } from './history.js';
import {
    ContentEditsSnapshot,
    FirstEditDifference,
    IsRestoringContentEdits,
    RestoreContentEdits,
} from './contentEdits.js';
import { IsTextEntry } from './shortcuts.js';
import { SaveDraft } from './draft.js';
import { DescribeShownField } from '../contentEditor/contentEditor.js';
import { FacePartById } from './faceSelection.js';

let lastEdits = null;
let typingElement = null;
let gesture = null;
let burstTimer = null;

function nowText()
{
    return JSON.stringify(ContentEditsSnapshot());
}

function fill(template, values)
{
    return Object.entries(values).reduce(
        (text, [key, value]) => text.replace(config.tokens[key], value),
        template,
    );
}

/** The name of a form edit: the section, the field and the value it now holds. */
function fieldLabel(before, after)
{
    const difference = FirstEditDifference(before, after);
    if (!difference)
    {
        return config.words.other;
    }
    const { section, field } = DescribeShownField(difference.path);
    const value = typeof difference.value === config.objectType
        ? config.words.blankValue
        : String(difference.value);
    const named = field ?? difference.path;
    return section
        ? fill(config.words.field, { section, field: named, value })
        : fill(config.words.fieldOnly, { field: named, value });
}

/** The name of a face gesture: what was done (move, resize, scale) and to which parts. */
export function GestureLabel(action, partIds)
{
    const names = partIds.map((id) => FacePartById(id)?.label ?? config.words.unnamed);
    const parts = names.length >= config.manyFrom
        ? fill(config.words.manyParts, { count: names.length })
        : names.join(config.words.partsJoiner);
    return fill(config.words.gesture[action], { parts });
}

function record(before, after, label)
{
    PushHistoryWith({
        contentEdits: JSON.parse(before),
        label,
    });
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
    record(before, after, fieldLabel(JSON.parse(before), JSON.parse(after)));
}

/** Makes every edit in progress count as one undo point once it ends. */
export function BeginContentGesture(label)
{
    if (gesture)
    {
        return;
    }
    gesture = {
        before: nowText(),
        label,
    };
}

/** Ends a gesture: one undo point when it changed anything. */
export function EndContentGesture()
{
    if (!gesture)
    {
        return;
    }
    const { before, label } = gesture;
    gesture = null;
    clearTimeout(burstTimer);
    const after = nowText();
    if (after === before)
    {
        lastEdits = after;
        return;
    }
    record(before, after, label);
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
export function ContentGestureBurst(label)
{
    BeginContentGesture(label);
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
