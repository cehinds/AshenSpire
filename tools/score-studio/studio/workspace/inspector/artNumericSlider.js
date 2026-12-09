// Shared editable numeric slider + preset dropdown combo control for Card Art Studio
// and the Inspector's inline Art Layers tune panel. Zero hardcoded strings or numbers.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';

const { studioSections } = inspector;
const { art } = studioSections;

const {
    canvas: canvasCfg,
    classes,
    glyphs,
    limits,
    textKeys: Keys,
} = artStudio;

function clampNumeric(value, min, max)
{
    return Math.max(min, Math.min(max, value));
}

function buildPresetButton({
    presets,
    unit,
    getValue,
    onPick,
    onHover,
})
{
    const dropBtn = El(DomTag.Button, classes.sliderDrop, glyphs.dropdown);
    dropBtn.type = InputType.button;
    dropBtn.title = StudioText(Keys.valuePresetsTip);
    dropBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        const choices = presets.map((preset) => (
            {
                value: preset,
                label: preset + unit,
            }
        ));
        ValuePicker(
            dropBtn,
            choices,
            getValue(),
            onPick,
            {
                searchable: false,
                ...(onHover && {
                    onHover: (choice) => onHover(choice
                        ? choice.value
                        : null),
                }),
            },
        );
    });
    return dropBtn;
}

/**
 * Builds a range slider paired with an editable numeric input and optional ValuePicker preset menu.
 * Returns { rowEl, input, numInput, setValue } for live two-way sync with canvas drags and nudges.
 */
export function BuildArtNumericSlider({
    label,
    min,
    max,
    step,
    presets,
    value,
    resetValue,
    unit,
    onLive,
    onCommit,
    onHover,
})
{
    const rowEl = El(DomTag.Div, art.tuneSliderRowClass);
    const labelEl = El(DomTag.Span, art.tuneSliderLabelClass, label);
    const input = El(DomTag.Input);
    input.type = InputType.range;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);

    let committedValue = clampNumeric(value, min, max);
    let editingValue = committedValue;
    let dirty = false;
    let dragging = false;
    input.value = String(committedValue);

    const combo = El(DomTag.Div, classes.sliderCombo);
    const numInput = El(DomTag.Input, classes.sliderInput);
    numInput.type = InputType.text;
    numInput.inputMode = limits.inputModeNumeric;
    numInput.value = String(committedValue);
    numInput.title = StudioText(Keys.valueInputTip);
    numInput.setAttribute(kit.menu.ariaLabelAttribute, label);
    const unitEl = El(DomTag.Span, classes.sliderUnit, unit);

    function syncDisplay(next)
    {
        committedValue = clampNumeric(next, min, max);
        input.value = String(committedValue);
        numInput.value = String(committedValue);
    }

    function valueFromPointer(pointerEvent)
    {
        const rect = input.getBoundingClientRect();
        if (!rect.width)
        {
            return committedValue;
        }
        const ratio = Math.max(
            canvasCfg.zero,
            Math.min(canvasCfg.stepPositive, (pointerEvent.clientX - rect.left) / rect.width),
        );
        const raw = min + ratio * (max - min);
        const snapped = min + Math.round((raw - min) / step) * step;
        return clampNumeric(snapped, min, max);
    }

    input.addEventListener(DomEvent.PointerDown, (event) =>
    {
        if (event.button !== canvasCfg.zero)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        dragging = true;
        input.focus();
        input.setPointerCapture?.(event.pointerId);
        const startValue = committedValue;
        let changed = false;
        const applyPointer = (pointerEvent) =>
        {
            const next = valueFromPointer(pointerEvent);
            if (next === committedValue)
            {
                return;
            }
            changed = true;
            syncDisplay(next);
            onLive?.(next);
        };
        applyPointer(event);
        const onMove = (moveEvent) => applyPointer(moveEvent);
        const onUp = () =>
        {
            dragging = false;
            input.removeEventListener(DomEvent.PointerMove, onMove);
            input.removeEventListener(DomEvent.PointerUp, onUp);
            input.removeEventListener(DomEvent.PointerCancel, onUp);
            if (changed || committedValue !== startValue)
            {
                onCommit?.(committedValue);
            }
        };
        input.addEventListener(DomEvent.PointerMove, onMove);
        input.addEventListener(DomEvent.PointerUp, onUp);
        input.addEventListener(DomEvent.PointerCancel, onUp);
    });

    input.addEventListener(DomEvent.Input, () =>
    {
        if (dragging)
        {
            return;
        }
        const next = Number(input.value);
        committedValue = next;
        numInput.value = String(next);
        onLive?.(next);
    });
    input.addEventListener(DomEvent.Change, () =>
    {
        if (dragging)
        {
            return;
        }
        onCommit?.(Number(input.value));
    });

    if (resetValue !== undefined)
    {
        const resetToDefault = () =>
        {
            syncDisplay(resetValue);
            onLive?.(resetValue);
            onCommit?.(resetValue);
        };
        input.addEventListener(DomEvent.DoubleClick, resetToDefault);
        labelEl.addEventListener(DomEvent.DoubleClick, resetToDefault);
    }

    numInput.addEventListener(DomEvent.Focus, () =>
    {
        editingValue = committedValue;
        dirty = false;
        numInput.select();
    });
    numInput.addEventListener(DomEvent.Click, () => numInput.select());
    numInput.addEventListener(DomEvent.Input, () =>
    {
        const trimmed = numInput.value.trim();
        if (!trimmed)
        {
            return;
        }
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed))
        {
            const clamped = clampNumeric(parsed, min, max);
            committedValue = clamped;
            input.value = String(clamped);
            dirty = true;
            onLive?.(clamped);
        }
    });
    numInput.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            event.stopPropagation();
            numInput.blur();
            return;
        }
        if (event.key === KeyName.Escape)
        {
            event.preventDefault();
            event.stopPropagation();
            syncDisplay(editingValue);
            if (dirty)
            {
                onLive?.(editingValue);
                onCommit?.(editingValue);
            }
            dirty = false;
            numInput.blur();
            return;
        }
        if (event.key === KeyName.ArrowUp || event.key === KeyName.ArrowDown)
        {
            event.preventDefault();
            event.stopPropagation();
            const dir = event.key === KeyName.ArrowUp
                ? canvasCfg.stepPositive
                : canvasCfg.stepNegative;
            const delta = event.shiftKey
                ? step * limits.shiftStepMultiplier
                : step;
            const next = clampNumeric(committedValue + dir * delta, min, max);
            syncDisplay(next);
            dirty = true;
            onLive?.(next);
        }
    });
    numInput.addEventListener(DomEvent.Blur, () =>
    {
        const trimmed = numInput.value.trim();
        const parsed = trimmed
            ? Number(trimmed)
            : Number.NaN;
        if (Number.isFinite(parsed))
        {
            const clamped = clampNumeric(Math.round(parsed), min, max);
            syncDisplay(clamped);
            if (dirty || clamped !== editingValue)
            {
                onLive?.(clamped);
                onCommit?.(clamped);
            }
        }
        else
        {
            syncDisplay(editingValue);
            if (dirty)
            {
                onLive?.(editingValue);
                onCommit?.(editingValue);
            }
        }
        dirty = false;
    });

    combo.append(numInput, unitEl);
    if (Array.isArray(presets) && presets.length)
    {
        combo.append(buildPresetButton({
            presets,
            unit,
            getValue: () => committedValue,
            onPick: (picked) =>
            {
                syncDisplay(picked);
                onLive?.(picked);
                onCommit?.(picked);
            },
            onHover,
        }));
    }

    rowEl.append(labelEl, input, combo);
    return {
        rowEl,
        input,
        numInput,
        setValue: syncDisplay,
    };
}
