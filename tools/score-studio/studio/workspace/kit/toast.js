// The workspace toast stack: newest on top under the topbar, at most a few at once, each one
// hides itself; resting the pointer on a toast holds it.
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El, Pixels } from './el.js';
import { KitFrame, ToastsEnabled } from './kitHost.js';
import { UpdateCoalescedToast } from './toastCoalesce.js';
import { CopyToClipboard } from '../hosted/outputClipboard.js';

const { toast, textKeys } = kit;
const { classes } = toast;
const NO_DURATION = 0;
const NO_HEIGHT = 0;

function ensureStack(frame)
{
    const existing = frame.querySelector(toast.stackSelector);
    if (existing)
    {
        return existing;
    }
    const stack = El(DomTag.Div, classes.stack);
    frame.append(stack);
    return stack;
}

function placeStack(stack, frame)
{
    const topbar = frame.querySelector(toast.topbarSelector);
    const topbarHeight = topbar
        ? topbar.offsetHeight
        : NO_HEIGHT;
    stack.style.top = Pixels(topbarHeight + toast.topGapPx);
}

function buildActionButton(item, action)
{
    const button = El(DomTag.Button, classes.action, action.label);
    button.addEventListener(DomEvent.Click, () =>
    {
        item.remove();
        action.run();
    });
    return button;
}

function buildCopyButton(message)
{
    const label = StudioText(textKeys.toastCopy);
    const copiedLabel = StudioText(textKeys.toastCopied);
    const button = El(DomTag.Button, classes.copy, label);
    button.addEventListener(DomEvent.Click, async () =>
    {
        if (await CopyToClipboard(String(message)))
        {
            button.textContent = copiedLabel;
            setTimeout(() =>
            {
                button.textContent = label;
            }, toast.copiedResetMs);
        }
    });
    return button;
}

function buildCloseButton(item)
{
    const close = El(DomTag.Button, classes.close, toast.closeGlyph);
    close.setAttribute(toast.ariaLabelAttribute, StudioText(textKeys.toastDismiss));
    close.addEventListener(DomEvent.Click, () => item.remove());
    return close;
}

function removeDuplicateToast(stack, message)
{
    const text = String(message);
    for (const child of Array.from(stack.children))
    {
        if (child.firstElementChild?.textContent === text)
        {
            child.remove();
        }
    }
}

function trimStack(stack)
{
    while (stack.children.length > toast.maxVisible)
    {
        stack.children[stack.children.length - 1].remove();
    }
}

// The toast hides after the time; the pointer on it holds it, and leaving gives it a short grace.
function scheduleHide(item, durationMs)
{
    if (durationMs <= NO_DURATION)
    {
        return;
    }
    let timer = setTimeout(() => item.remove(), durationMs);
    item.addEventListener(DomEvent.PointerEnter, () => clearTimeout(timer));
    item.addEventListener(DomEvent.PointerLeave, () =>
    {
        timer = setTimeout(() => item.remove(), toast.leaveGraceMs);
    });
    // A coalesced update shows the toast again for the full time.
    item.restartHide = () =>
    {
        clearTimeout(timer);
        timer = setTimeout(() => item.remove(), durationMs);
    };
}

/**
 * Shows a message; action is { label, run } or null. settings.coalesceKey folds repeats of one
 * field's edit into one toast. settings.durationMs sets how long it stays
 * (0 keeps it until it is closed). Nothing shows while toasts are turned off.
 */
export function WorkspaceToast(message, action, settings = {})
{
    if (!ToastsEnabled())
    {
        return;
    }
    const frame = KitFrame();
    const stack = ensureStack(frame);
    placeStack(stack, frame);
    if (settings.coalesceKey && UpdateCoalescedToast(stack, message, settings.coalesceKey, toast))
    {
        return;
    }
    const item = El(DomTag.Div, classes.item);
    if (settings.coalesceKey)
    {
        item.dataset[toast.coalesceKeyData] = settings.coalesceKey;
        item.dataset[toast.shownAtData] = String(Date.now());
    }
    const isError = settings.tone === toast.errorTone;
    if (isError)
    {
        item.classList.add(classes.error);
        item.setAttribute(toast.roleAttribute, toast.alertRole);
    }
    item.append(El(DomTag.Span, '', message));
    if (isError)
    {
        item.append(buildCopyButton(message));
    }
    if (action)
    {
        item.append(buildActionButton(item, action));
    }
    item.append(buildCloseButton(item));
    removeDuplicateToast(stack, message);
    stack.prepend(item);
    trimStack(stack);
    scheduleHide(item, settings.durationMs ?? toast.durationMs);
}

/** Removes every toast in the stack. */
export function ClearWorkspaceToasts()
{
    const stack = KitFrame()?.querySelector(toast.stackSelector);
    stack?.replaceChildren();
}
