// The shared number box keeps typed text, writes once it settles, and never rewrites the box.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import cases from './fixtures/content-editor-number-input.json' with { type: 'json' };
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import {
    BindNumberInput,
    IsPartialNumber,
    NormalizeDecimal,
    RoundNumber,
    StepNumber,
} from '../tools/score-studio/contentEditor/formKit/numberInput.js';

const { titles } = cases;
const settings = {
    ...UI_CONFIG.formKit.numberInput,
    debounceMs: cases.debounceMs,
};

function fakeInput()
{
    const listeners = new Map();
    const classes = new Set();
    const attributes = new Map();
    const input = {
        assignments: 0,
        shown: '',
        classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name) },
        setAttribute: (name, value) => attributes.set(name, value),
        addEventListener: (type, run) => listeners.set(type, run),
        fire: (type, event = {}) => listeners.get(type)?.({ preventDefault() {}, ...event }),
        classes,
    };
    Object.defineProperty(input, cases.valueProperty, {
        get: () => input.shown,
        set: (text) =>
        {
            input.assignments += 1;
            input.shown = text;
        },
    });
    return input;
}

function bound(options = {})
{
    const writes = [];
    const input = fakeInput();
    BindNumberInput(input, {
        settings,
        value: options.value,
        step: cases.step,
        allowBlank: options.allowBlank,
        onCommit: (text, number) => writes.push(number),
    });
    input.assignments = 0;
    return { input, writes };
}

function typeText(input, text)
{
    let shown = '';
    for (const character of text)
    {
        shown += character;
        input.shown = shown;
        input.fire(settings.events.input);
    }
}

test(titles.partial, () =>
{
    cases.partials.forEach((text) => assert.ok(IsPartialNumber(text, settings), text));
    cases.notPartials.forEach((text) => assert.ok(!IsPartialNumber(text, settings), text));
});

test(titles.typing, () =>
{
    const { input, writes } = bound();
    typeText(input, cases.typedText);
    assert.deepEqual(writes, []);
    input.fire(settings.events.blur);
    assert.deepEqual(writes, [cases.typedNumber]);
});

test(titles.negative, () =>
{
    const { input, writes } = bound();
    typeText(input, cases.negativeText);
    input.fire(settings.events.blur);
    assert.deepEqual(writes, [cases.negativeNumber]);
});

test(titles.comma, () =>
{
    const { input, writes } = bound();
    typeText(input, cases.commaText);
    input.fire(settings.events.blur);
    assert.deepEqual(writes, [cases.commaNumber]);
    assert.equal(NormalizeDecimal(cases.commaText, settings), String(cases.commaNumber));
});

test(titles.blank, () =>
{
    const allowed = bound({ value: cases.initial, allowBlank: true });
    allowed.input.shown = '';
    allowed.input.fire(settings.events.blur);
    assert.deepEqual(allowed.writes, [undefined]);
    const refused = bound({ value: cases.initial });
    refused.input.shown = '';
    refused.input.fire(settings.events.blur);
    assert.deepEqual(refused.writes, []);
    assert.equal(refused.input.shown, String(cases.initial));
});

test(titles.invalid, () =>
{
    const { input, writes } = bound({ value: cases.initial });
    input.shown = cases.badText;
    input.fire(settings.events.blur);
    assert.deepEqual(writes, []);
    assert.equal(input.shown, String(cases.initial));
    assert.ok(input.classes.has(settings.classes.hint));
});

test(titles.caret, () =>
{
    const { input } = bound();
    typeText(input, cases.typedText);
    assert.equal(input.assignments, 0);
});

test(titles.debounce, async () =>
{
    const { input, writes } = bound();
    typeText(input, cases.typedText);
    await new Promise((done) => setTimeout(done, cases.waitMs));
    assert.deepEqual(writes, [cases.typedNumber]);
    assert.equal(input.shown, cases.typedText);
});

test(titles.steps, () =>
{
    const { input, writes } = bound({ value: cases.initial });
    input.fire(settings.events.keydown, { key: cases.up });
    input.fire(settings.events.keydown, { key: cases.up, shiftKey: true });
    input.fire(settings.events.keydown, { key: cases.up, altKey: true });
    input.fire(settings.events.keydown, { key: cases.down });
    assert.deepEqual(writes, [
        cases.steps.up,
        cases.steps.up + settings.shiftFactor,
        cases.steps.up + settings.shiftFactor + settings.altFactor,
        cases.steps.up + settings.shiftFactor + settings.altFactor - 1,
    ]);
});

test(titles.round, () =>
{
    assert.equal(RoundNumber(cases.roundA + cases.roundB, settings), cases.roundSum);
    const request = { step: cases.roundB, direction: 1 };
    assert.equal(StepNumber(cases.roundA, request, settings), cases.roundSum);
});

test(titles.wheel, () =>
{
    const { input, writes } = bound({ value: cases.initial });
    globalThis.document = { activeElement: null };
    input.fire(settings.events.wheel, { deltaY: cases.wheelUp });
    assert.deepEqual(writes, []);
    globalThis.document = { activeElement: input };
    input.fire(settings.events.wheel, { deltaY: cases.wheelUp });
    assert.deepEqual(writes, [cases.steps.up]);
    delete globalThis.document;
});
