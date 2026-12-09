// Compact inline numeric stepper: [ - ] [ input ] [ + ] for rapid amount/stack/limit tuning
// without needing to open a dropdown. Shared by Effects and Triggers rows.
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { El } from '../kit/el.js';

const {
    effects,
} = inspector;
const { stepper } = effects;
const MINUS_GLYPH = stepper.minusGlyph;
const PLUS_GLYPH = stepper.plusGlyph;
const SPACE = stepper.space;

function stepTip(base, suffix)
{
    return [base, suffix].filter(Boolean).join(SPACE);
}

function formatDisplay(value, signed)
{
    if (signed && value > 0)
    {
        return `${PLUS_GLYPH}${value}`;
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
    const button = El(DomTag.Button, stepper.btnClass, glyph);
    button.type = DomTag.Button;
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
    const wrap = El(DomTag.Span, stepper.wrapClass);
    if (title)
    {
        wrap.title = title;
    }
    if (!editable || !Number.isFinite(value))
    {
        const locked = El(DomTag.Span, stepper.readonlyClass, String(value ?? ''));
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

    const baseTip = title || ariaLabel;
    const decBtn = stepButton(
        MINUS_GLYPH,
        stepTip(baseTip, stepper.stepMinusSuffix),
        value <= range.min,
        () => emit(value - 1),
    );
    const incBtn = stepButton(
        PLUS_GLYPH,
        stepTip(baseTip, stepper.stepPlusSuffix),
        value >= range.max,
        () => emit(value + 1),
    );

    const input = El(DomTag.Input, stepper.inputClass);
    input.type = stepper.inputType;
    input.inputMode = stepper.inputMode;
    input.value = formatDisplay(value, signed);
    input.setAttribute(DomAttr.ariaLabel, ariaLabel || title || stepper.defaultAriaLabel);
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
