// The Output pane's Word wrap choice: off keeps each row to one line, on lets a row grow to its
// text. The choice is kept in this browser; an unreadable store falls back to the default.
import hosted from '../config/hosted.json' with { type: 'json' };

const { wrap, toggleOnClass } = hosted.output;

/** Reads the kept choice from the storage; the default when nothing is kept or it can't be read. */
export function ReadWrap(storage)
{
    try
    {
        const stored = storage?.getItem(wrap.storageKey);
        if (stored === null || stored === undefined)
        {
            return wrap.default;
        }
        return stored === wrap.storedOn;
    }
    catch
    {
        return wrap.default;
    }
}

function writeWrap(storage, isOn)
{
    try
    {
        storage?.setItem(
            wrap.storageKey,
            isOn
                ? wrap.storedOn
                : wrap.storedOff,
        );
    }
    catch
    {
        // Storage is unavailable or full: the choice then lasts for this page only.
    }
}

/** Shows the choice on the list's wrap class and the button's pressed state. */
export function PaintWrap(isOn, { list, button })
{
    list?.classList.toggle(wrap.onClass, isOn);
    button?.classList.toggle(toggleOnClass, isOn);
    button?.setAttribute(wrap.pressedAttribute, String(isOn));
}

/** Flips the choice, shows it and keeps it; returns the new choice. */
export function ToggleWrap(isOn, targets, storage)
{
    const next = !isOn;
    PaintWrap(next, targets);
    writeWrap(storage, next);
    return next;
}
