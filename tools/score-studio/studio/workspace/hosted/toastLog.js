// The Terminal's Console: every toast Studio shows (saves, deploys, git, errors) is written here
// with a time stamp. Studio's toast stack draws them in the frame, so the log reads each one as it
// is added there; RecordConsoleLine takes a line from any other source.
import hosted from '../config/hosted.json' with { type: 'json' };
import { KitFrame } from '../kit/kitHost.js';

const { terminal, selectors } = hosted;
const lines = [];
const listeners = new Set();
let installed = false;

function stamp()
{
    return new Date()
        .toTimeString()
        .slice(terminal.stampStart, terminal.stampLength);
}

/** Adds a line to the console and tells whoever listens. */
export function RecordConsoleLine(text)
{
    const line = `[${stamp()}] ${text}`;
    lines.push(line);
    if (lines.length > terminal.maxConsoleLines)
    {
        lines.splice(0, lines.length - terminal.maxConsoleLines);
    }
    listeners.forEach((listener) => listener(line, text));
}

/** The console's lines so far, oldest first. */
export function ConsoleLines()
{
    return [...lines];
}

/** Empties the console. */
export function ClearConsole()
{
    lines.length = 0;
    listeners.forEach((listener) => listener(null));
}

/** Calls the listener with each new line and its bare text (null when cleared); returns remover. */
export function OnConsoleLine(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function recordToast(item)
{
    const text = item.querySelector(selectors.toastText)?.textContent;
    if (text)
    {
        RecordConsoleLine(text);
    }
}

function watchStack(stack)
{
    new MutationObserver((changes) =>
    {
        changes
            .flatMap((change) => [...change.addedNodes])
            .filter((node) => node.nodeType === Node.ELEMENT_NODE)
            .forEach(recordToast);
    }).observe(stack, { childList: true });
}

/** Starts reading the frame's toasts into the console. */
export function InstallToastLog()
{
    const frame = KitFrame();
    if (installed || !frame)
    {
        return;
    }
    installed = true;
    const existing = frame.querySelector(selectors.toastStack);
    if (existing)
    {
        watchStack(existing);
        return;
    }
    const waiter = new MutationObserver(() =>
    {
        const stack = frame.querySelector(selectors.toastStack);
        if (stack)
        {
            waiter.disconnect();
            watchStack(stack);
        }
    });
    waiter.observe(frame, { childList: true });
}
