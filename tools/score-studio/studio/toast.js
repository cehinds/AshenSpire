// The Score Studio toast stack: short status lines, newest on top, each one hides itself.
// Toast(message) is the plain form; Toast(message, { tone, actionLabel, onAction, durationMs })
// adds a tone, an inline action and a custom time (0 keeps it until it is closed).
import toastConfig from './toast.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import { StudioSettings } from './kit/studioConfig.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';
import { ClearWorkspaceToasts, WorkspaceToast } from './workspace/kit/toast.js';
import { CopyToClipboard } from './workspace/hosted/outputClipboard.js';

const {
    classes,
    events: ToastEvent,
    attributes: Attribute,
} = toastConfig;
const NO_TIMER = 0;
const NO_DURATION = 0;
const NO_INSET = 0;
const HoverHold = Symbol();
const FocusHold = Symbol();

const stack = [];
const placedContainers = new WeakSet();

function pixels(value)
{
    return `${value}${toastConfig.pixelUnit}`;
}

// The top edge of the window for a top anchor is the bottom of the topbar, so no toast covers it.
function topInset()
{
    const topbar = document.querySelector(toastConfig.topbarSelector);
    return topbar
        ? Math.max(topbar.getBoundingClientRect().bottom, NO_INSET)
        : NO_INSET;
}

function placeSides(container)
{
    const sides = toastConfig.anchors[toastConfig.anchor];
    for (const [side, offsetSetting] of Object.entries(sides))
    {
        const inset = side === toastConfig.insetSide
            ? topInset()
            : NO_INSET;
        container.style[side] = pixels(toastConfig[offsetSetting] + inset);
    }
}

function placeContainer(container)
{
    placeSides(container);
    container.style.gap = pixels(toastConfig.gapPx);
    container.className = toastConfig.containerClass;
    container.setAttribute(DomAttr.role, toastConfig.containerRole);
    container.setAttribute(Attribute.ariaLive, toastConfig.liveRegion);
}

// Reuses the page's #studio-toast, or builds one when the page has none.
function ensureContainer()
{
    let container = document.getElementById(toastConfig.elementId);
    if (!container)
    {
        container = document.createElement(DomTag.Div);
        container.id = toastConfig.elementId;
        document.body.append(container);
    }
    if (!placedContainers.has(container))
    {
        placeContainer(container);
        placedContainers.add(container);
        window.addEventListener(DomEvent.Resize, () => placeSides(container));
    }
    placeSides(container);
    return container;
}

function toneOf(toneName)
{
    return toastConfig.tones[toneName] || toastConfig.tones[toastConfig.defaultTone];
}

function buildButton(className, text)
{
    const button = document.createElement(DomTag.Button);
    button.type = InputType.button;
    button.className = className;
    button.textContent = text;
    return button;
}

function dismiss(record)
{
    if (record.closed)
    {
        return;
    }
    record.closed = true;
    clearTimeout(record.timerId);
    record.timerId = NO_TIMER;
    record.node.remove();
    const index = stack.indexOf(record);
    if (index >= 0)
    {
        stack.splice(index, 1);
    }
    if (stack.length === 0)
    {
        record.container.classList.add(toastConfig.hiddenClass);
    }
}

function startTimer(record)
{
    if (record.closed || record.remainingMs <= NO_DURATION)
    {
        return;
    }
    record.startedAt = Date.now();
    record.timerId = setTimeout(() => dismiss(record), record.remainingMs);
}

function pauseTimer(record)
{
    if (record.timerId === NO_TIMER)
    {
        return;
    }
    clearTimeout(record.timerId);
    record.timerId = NO_TIMER;
    record.remainingMs -= Date.now() - record.startedAt;
}

function resumeTimer(record)
{
    if (record.holds.size > 0 || record.timerId !== NO_TIMER)
    {
        return;
    }
    startTimer(record);
}

function hold(record, source)
{
    record.holds.add(source);
    pauseTimer(record);
}

function release(record, source)
{
    record.holds.delete(source);
    resumeTimer(record);
}

// The timer waits while the pointer rests on a toast or focus is inside it.
function bindPause(record)
{
    const { node } = record;
    node.addEventListener(DomEvent.PointerEnter, () => hold(record, HoverHold));
    node.addEventListener(DomEvent.PointerLeave, () => release(record, HoverHold));
    node.addEventListener(DomEvent.FocusIn, () => hold(record, FocusHold));
    node.addEventListener(ToastEvent.focusOut, () => release(record, FocusHold));
}

function buildItem(message, options, record)
{
    const tone = toneOf(options.tone);
    const item = document.createElement(DomTag.Div);
    item.className = classes.item;
    item.classList.add(tone.class);
    if (tone.role)
    {
        item.setAttribute(DomAttr.role, tone.role);
    }
    const text = document.createElement(DomTag.Span);
    text.className = classes.message;
    text.textContent = message;
    item.append(text);
    if (options.tone === toastConfig.errorTone)
    {
        const copyLabel = StudioText(toastConfig.copyLabelKey);
        const copiedLabel = StudioText(toastConfig.copiedLabelKey);
        const copy = buildButton(classes.copy, copyLabel);
        copy.addEventListener(DomEvent.Click, async () =>
        {
            if (await CopyToClipboard(String(message)))
            {
                copy.textContent = copiedLabel;
                setTimeout(() =>
                {
                    copy.textContent = copyLabel;
                }, toastConfig.copiedResetMs);
            }
        });
        item.append(copy);
    }
    if (options.actionLabel)
    {
        const action = buildButton(classes.action, options.actionLabel);
        action.addEventListener(DomEvent.Click, () =>
        {
            options.onAction?.();
            dismiss(record);
        });
        item.append(action);
    }
    const closeLabel = StudioText(toastConfig.closeLabelKey);
    const close = buildButton(classes.close, toastConfig.closeGlyph);
    close.setAttribute(DomAttr.ariaLabel, closeLabel);
    close.addEventListener(DomEvent.Click, () => dismiss(record));
    item.append(close);
    return item;
}

function trimStack()
{
    while (stack.length > toastConfig.maxVisible)
    {
        dismiss(stack[0]);
    }
}

// The workspace draws its own toast stack; its action takes the same label and callback.
function workspaceAction(options)
{
    return options.actionLabel
        ? {
            label: options.actionLabel,
            run: () => options.onAction?.(),
        }
        : null;
}

/** Shows a message in the toast stack; options set its tone, action button and time. */
export function Toast(message, options = {})
{
    if (IsWorkspaceOn())
    {
        WorkspaceToast(
            message,
            workspaceAction(options),
            {
                durationMs: options.durationMs,
                tone: options.tone,
            },
        );
        return;
    }
    const container = ensureContainer();
    const record = {
        container,
        node: null,
        timerId: NO_TIMER,
        startedAt: 0,
        remainingMs: options.durationMs ?? StudioSettings.timing.toastVisibleMs,
        holds: new Set(),
        closed: false,
    };
    record.node = buildItem(message, options, record);
    bindPause(record);
    container.prepend(record.node);
    container.classList.remove(toastConfig.hiddenClass);
    stack.push(record);
    startTimer(record);
    trimStack();
}

/** Closes every toast at once. */
export function ClearToasts()
{
    if (IsWorkspaceOn())
    {
        ClearWorkspaceToasts();
    }
    for (const record of [...stack])
    {
        dismiss(record);
    }
}
