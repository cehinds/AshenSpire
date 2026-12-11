// The one number box of a Game rules form. It keeps what is typed as text, writes only when the
// text settles into a whole number, and never rewrites the box while the person is typing, so
// "0.85" typed one character at a time never passes through a written 0 or 8.
const NOTHING = String();

/** A decimal comma becomes a point; the text is trimmed. */
export function NormalizeDecimal(text, settings)
{
    const trimmed = String(text ?? NOTHING).trim();
    return trimmed.replace(new RegExp(settings.commaPattern, settings.commaFlags), settings.dot);
}

/** True for text that could still become a number: "", "-", ".", "0.", "1.0". */
export function IsPartialNumber(text, settings)
{
    return new RegExp(settings.partialPattern).test(NormalizeDecimal(text, settings));
}

/** The number the text is when it is a whole one, else undefined ("0." is not yet whole). */
export function SettledNumber(text, settings)
{
    const normalized = NormalizeDecimal(text, settings);
    return new RegExp(settings.settledPattern).test(normalized)
        ? Number(normalized)
        : undefined;
}

/** A number rounded to the box's precision, so 0.1 + 0.2 reads 0.3. */
export function RoundNumber(value, settings)
{
    return Number(value.toFixed(settings.precision));
}

/** The text a stored value shows. */
export function FormatNumber(value, settings)
{
    return value === undefined || value === null || Number.isNaN(value)
        ? NOTHING
        : String(RoundNumber(Number(value), settings));
}

/** The value one arrow press or wheel notch away; Shift is bigger, Alt smaller. */
export function StepNumber(current, request, settings)
{
    const factor = request.shift
        ? settings.shiftFactor
        : request.alt
            ? settings.altFactor
            : 1;
    const amount = (request.step ?? settings.defaultStep) * factor * request.direction;
    return RoundNumber(current + amount, settings);
}

function flashHint(input, settings)
{
    input.title = settings.hintText;
    input.classList.add(settings.classes.hint);
    setTimeout(() => input.classList.remove(settings.classes.hint), settings.hintMs);
}

/**
 * Makes `input` a number box. options: settings, value (shown at first), step, allowBlank, and
 * onCommit(text, number) called once per commit with the normalized text.
 */
export function BindNumberInput(input, options)
{
    const { settings } = options;
    let committed = options.value;
    let timer = null;
    input.type = settings.type;
    input.setAttribute(settings.inputModeAttribute, settings.inputMode);
    input.value = FormatNumber(options.value, settings);

    const settle = (isFinal) =>
    {
        clearTimeout(timer);
        const text = NormalizeDecimal(input.value, settings);
        if (text === NOTHING)
        {
            return settleBlank(isFinal);
        }
        const number = Number(text);
        if (!Number.isFinite(number) || !IsPartialNumber(text, settings))
        {
            return revert(isFinal);
        }
        if (number !== committed)
        {
            committed = number;
            options.onCommit(text, number);
        }
        if (isFinal)
        {
            input.value = FormatNumber(number, settings);
        }
    };
    const settleBlank = (isFinal) =>
    {
        if (!options.allowBlank)
        {
            return revert(isFinal);
        }
        if (committed !== undefined)
        {
            committed = undefined;
            options.onCommit(NOTHING, undefined);
        }
    };
    const revert = (isFinal) =>
    {
        if (!isFinal)
        {
            return;
        }
        input.value = FormatNumber(committed, settings);
        flashHint(input, settings);
    };
    const nudge = (event, direction) =>
    {
        event.preventDefault();
        const shown = SettledNumber(input.value, settings) ?? committed ?? 0;
        const request = {
            step: options.step,
            direction,
            shift: event.shiftKey,
            alt: event.altKey,
        };
        input.value = FormatNumber(StepNumber(shown, request, settings), settings);
        settle(true);
    };
    input.addEventListener(settings.events.input, () =>
    {
        clearTimeout(timer);
        if (SettledNumber(input.value, settings) !== undefined)
        {
            timer = setTimeout(() => settle(false), settings.debounceMs);
        }
    });
    input.addEventListener(settings.events.blur, () => settle(true));
    input.addEventListener(settings.events.keydown, (event) =>
    {
        const { keys } = settings;
        if (event.key === keys.commit)
        {
            settle(true);
        }
        if (event.key === keys.up || event.key === keys.down)
        {
            nudge(event, event.key === keys.up ? 1 : -1);
        }
    });
    input.addEventListener(settings.events.wheel, (event) =>
    {
        if (globalThis.document?.activeElement === input)
        {
            nudge(event, event.deltaY < 0 ? 1 : -1);
        }
    });
    return input;
}
