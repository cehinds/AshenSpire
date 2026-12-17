// A dense number control: [-][ value ][+] and a slider that agree. The pure helpers clamp and
// step; BindNumberSteppers wires every control root under a host (typing, the buttons with
// hold-to-repeat, Arrow Up and Down, and the slider) and reports each new value.
import config from './numberStepper.json' with { type: 'json' };
import {
    DomEvent,
    KeyName,
} from '../dom.js';

const KEYBOARD_CLICK = 0;
const {
    selectors: SELECTORS,
    hold: HOLD,
    directions: DIRECTIONS,
    decimalSeparator: DECIMAL_SEPARATOR,
    unitStep: UNIT_STEP,
} = config;

/** The part names of a control's line in the layout's order (the default layout if unknown). */
export function StepperPartOrder(layout)
{
    return config.layouts[layout] ?? config.layouts[config.layouts.default];
}

function decimalsOf(step)
{
    const [, fraction = ''] = String(step).split(DECIMAL_SEPARATOR);
    return fraction.length;
}

/** The value limited to min..max; anything that is not a number becomes min. */
export function ClampToRange({
    value,
    min,
    max,
})
{
    const number = Number(value);
    if (!Number.isFinite(number))
    {
        return min;
    }
    return Math.min(max, Math.max(min, number));
}

/** The value one step up (direction 1) or down (-1), kept in range and free of float noise. */
export function StepValue({
    value,
    direction,
    step = UNIT_STEP,
    min,
    max,
})
{
    const moved = ClampToRange({
        value,
        min,
        max,
    }) + direction * step;
    const decimals = decimalsOf(step);
    return ClampToRange({
        value: Number(moved.toFixed(decimals)),
        min,
        max,
    });
}

function limitsOf(input)
{
    return {
        min: Number(input.min),
        max: Number(input.max),
        step: Number(input.step) || UNIT_STEP,
    };
}

function partsOf(control)
{
    return {
        input: control.querySelector(SELECTORS.input),
        range: control.querySelector(SELECTORS.range),
        decrease: control.querySelector(SELECTORS.decrease),
        increase: control.querySelector(SELECTORS.increase),
    };
}

const holdStops = new Set();
let releaseBound = false;

function stopAllHolds()
{
    holdStops.forEach(stop => stop());
    holdStops.clear();
}

function bindReleaseOnce()
{
    if (releaseBound)
    {
        return;
    }
    releaseBound = true;
    [DomEvent.PointerUp, DomEvent.PointerCancel].forEach(name =>
    {
        document.addEventListener(name, stopAllHolds);
    });
}

function bindHold(button, press)
{
    bindReleaseOnce();
    let delayTimer = null;
    let repeatTimer = null;
    const stop = () =>
    {
        clearTimeout(delayTimer);
        clearInterval(repeatTimer);
    };
    button.addEventListener(DomEvent.PointerDown, () =>
    {
        holdStops.add(stop);
        press();
        delayTimer = setTimeout(() =>
        {
            repeatTimer = setInterval(press, HOLD.repeatMs);
        }, HOLD.delayMs);
    });
    button.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.detail === KEYBOARD_CLICK)
        {
            press();
        }
    });
}

function bindControl(control, onChange)
{
    const parts = partsOf(control);
    const limits = limitsOf(parts.input);
    const commit = (value) =>
    {
        const next = ClampToRange({
            value,
            ...limits,
        });
        parts.input.value = String(next);
        parts.range.value = String(next);
        onChange(control, next);
    };
    const stepBy = direction => () => commit(StepValue({
        value: parts.input.value,
        direction,
        ...limits,
    }));
    bindHold(parts.decrease, stepBy(DIRECTIONS.decrease));
    bindHold(parts.increase, stepBy(DIRECTIONS.increase));
    parts.range.addEventListener(DomEvent.Input, () => commit(parts.range.value));
    parts.input.addEventListener(DomEvent.Change, () => commit(parts.input.value));
    parts.input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const direction = {
            [KeyName.ArrowUp]: DIRECTIONS.increase,
            [KeyName.ArrowDown]: DIRECTIONS.decrease,
        }[event.key];
        if (direction)
        {
            event.preventDefault();
            stepBy(direction)();
        }
    });
}

/** Binds each control root under host; onChange(controlNode, nextValue) gets every change. */
export function BindNumberSteppers(host, onChange)
{
    host.querySelectorAll(config.selectors.control).forEach(control =>
    {
        bindControl(control, onChange);
    });
}
