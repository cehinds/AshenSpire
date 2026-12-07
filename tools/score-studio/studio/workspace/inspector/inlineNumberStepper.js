// Compact inline numeric stepper: [ - ] [ input ] [ + ] for rapid amount/stack/limit tuning
// without needing to open a dropdown. Shared by Effects and Triggers rows.
import { DomEvent, KeyName } from '../../kit/dom.js';
import { El } from '../kit/el.js';

const MINUS_GLYPH = '−';
const PLUS_GLYPH = '+';

function formatDisplay(value, signed)
{
    if (signed && value > 0)
    {
        return `+${value}`;
    }
    return String(value);
}

function clampValue(raw, range)
{
    const parsed = Number(raw);
    const base = Number.isFinite(parsed)
        ? Math.round(parsed)
        : range.min;
    return Math.min(range.max, Math.max(range.min, base));
}

function stepButton(glyph, title, disabled, onClick)
{
    const button = El('button', 'inline-step-btn', glyph);
    button.type = 'button';
    button.title = title;
    button.disabled = disabled;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick();
    });
    return button;
}

/**
 * Compact [ - | value | + ] numeric control with direct typing and single-commit guard.
 * options: { value, range: { min, max }, signed, title, ariaLabel, editable, onChange(next) }
 */
export function InlineNumberStepper(options)
{
    const {
        value,
        range,
        signed = false,
        title = '',
        ariaLabel = '',
        editable = true,
        onChange,
    } = options;
    const wrap = El('span', 'inline-stepper');
    if (title)
    {
        wrap.title = title;
    }
    if (!editable || !Number.isFinite(value))
    {
        const locked = El('span', 'inline-step-readonly', String(value ?? ''));
        wrap.append(locked);
        return wrap;
    }

    let committed = false;
    const emit = (nextRaw) =>
    {
        if (committed)
        {
            return;
        }
        const next = clampValue(nextRaw, range);
        input.value = formatDisplay(next, signed);
        if (next === value)
        {
            return;
        }
        committed = true;
        onChange(next);
    };

    const decBtn = stepButton(
        MINUS_GLYPH,
        `${title || ariaLabel} (${MINUS_GLYPH}1)`.trim(),
        value <= range.min,
        () => emit(value - 1),
    );
    const incBtn = stepButton(
        PLUS_GLYPH,
        `${title || ariaLabel} (${PLUS_GLYPH}1)`.trim(),
        value >= range.max,
        () => emit(value + 1),
    );

    const input = El('input', 'inline-step-input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.value = formatDisplay(value, signed);
    input.setAttribute('aria-label', ariaLabel || title || 'Amount');
    input.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    input.addEventListener(DomEvent.Focus, () => input.select());
    input.addEventListener(DomEvent.Change, () => emit(input.value));
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            emit(input.value);
        }
        else if (event.key === KeyName.ArrowUp)
        {
            event.preventDefault();
            emit(value + 1);
        }
        else if (event.key === KeyName.ArrowDown)
        {
            event.preventDefault();
            emit(value - 1);
        }
    });

    wrap.append(decBtn, input, incBtn);
    return wrap;
}
