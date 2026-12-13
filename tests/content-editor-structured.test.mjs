import assert from 'node:assert/strict';
import test from 'node:test';
import { withKitDom } from './helpers/kit-dom.mjs';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import cases from './fixtures/content-editor-structured.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import {
    CreateFieldRenderers,
    RenderField,
} from '../tools/score-studio/contentEditor/fieldRenderers.js';

const { names, field, source, key } = cases;
const registry = CreateFieldRenderers(UI_CONFIG);

function draw(value = source, options = {})
{
    const writes = [];
    const context = {
        path: field.path,
        slots: { Add() {} },
        onChange: next => writes.push(next),
    };
    const config = { ...field, ...options };
    const panel = RenderField(registry, UI_CONFIG, config, structuredClone(value), context);
    return { writes, panel };
}

function show(group)
{
    group.open = true;
    group.dispatchEvent({ type: DomEvent.Toggle });
    return group;
}

function type(input, value)
{
    input.value = value;
    input.dispatchEvent({ type: DomEvent.Input });
}

test(names.shape, () => withKitDom(() =>
{
    const { writes, panel } = draw();
    assert.equal(panel.querySelectorAll(DomTag.Details).length, cases.branches);
    assert.equal(panel.querySelectorAll(cases.control).length, 0);
    const outer = show(panel.querySelector(DomTag.Details));
    const item = show(outer.querySelector(DomTag.Details));
    const [id, amount, enabled] = item.querySelectorAll(cases.control);
    assert.equal(amount.getAttribute(DomAttr.ariaLabel), cases.leaf);
    assert.equal(id.value, source[key][0].id);
    enabled.checked = false;
    enabled.dispatchEvent({ type: DomEvent.Change });
    const expected = structuredClone(source);
    expected[key][0].enabled = false;
    assert.deepEqual(writes[0], expected);
    assert.equal(panel.querySelectorAll(DomTag.Button).length, 0);
}));

test(names.stable, () => withKitDom(() =>
{
    const { writes, panel } = draw();
    const search = panel.querySelector(cases.search);
    type(search, cases.amount);
    const amount = panel.querySelector(cases.control);
    amount.value = cases.input;
    amount.dispatchEvent({ type: DomEvent.Blur });
    assert.equal(writes[0][key][0].amount, cases.amountValue);
    type(search, cases.enabled);
    const enabled = panel.querySelector(cases.control);
    enabled.checked = false;
    enabled.dispatchEvent({ type: DomEvent.Change });
    assert.equal(writes[0][key][0].enabled, true);
    assert.equal(writes[1][key][0].enabled, false);
    assert.deepEqual(writes[1].nested, source.nested);
    assert.equal(writes[1].hidden, source.hidden);
    assert.equal(writes[1][key][0].none, null);
    type(search, '');
    assert.equal(writes.length, cases.edits);
}));

test(names.lock, () => withKitDom(() =>
{
    const { writes, panel } = draw(source, { readOnly: true });
    const outer = show(panel.querySelector(DomTag.Details));
    const item = show(outer.querySelector(DomTag.Details));
    const id = item.querySelector(cases.control);
    assert.ok(id.disabled);
    type(id, cases.revised);
    assert.deepEqual(writes, []);
}));

test(names.rows, () => withKitDom(() =>
{
    const { writes, panel } = draw(cases.list, { allowRows: true });
    const buttons = () => panel.querySelector(cases.action).children;
    buttons()[0].click();
    assert.deepEqual(writes[0], [cases.list[0], ...cases.list]);
    const first = show(panel.querySelector(DomTag.Details));
    type(first.querySelector(cases.control), cases.revised);
    assert.equal(writes[1][0].id, cases.revised);
    assert.deepEqual(writes[1][1], cases.list[0]);
    buttons()[cases.downIndex].click();
    assert.equal(writes.at(-1)[1].id, cases.revised);
    buttons().at(-1).click();
    assert.equal(writes.at(-1)[0].id, cases.revised);
}));

test(names.empty, () => withKitDom(() =>
{
    const { writes, panel } = draw([], { allowRows: true, rowTemplate: cases.list[0] });
    panel.querySelector(DomTag.Button).click();
    assert.deepEqual(writes[0], [cases.list[0]]);
    panel.querySelector(cases.action).children.at(-1).click();
    assert.deepEqual(writes[1], []);
}));

test(names.original, () => withKitDom(() =>
{
    const { panel } = draw(source, UI_CONFIG.jsonField);
    assert.deepEqual(JSON.parse(panel.querySelector(DomTag.TextArea).value), source);
}));

test(names.open, () => withKitDom(() =>
{
    const { panel } = draw();
    const outer = show(panel.querySelector(DomTag.Details));
    show(outer.querySelector(DomTag.Details));
    const search = panel.querySelector(cases.search);
    type(search, cases.amount);
    const amount = panel.querySelector(cases.control);
    amount.value = cases.input;
    amount.dispatchEvent({ type: DomEvent.Blur });
    type(search, '');
    const restored = panel.querySelector(DomTag.Details);
    assert.ok(restored.open && restored.querySelector(DomTag.Details).open);
    assert.equal(restored.querySelectorAll(cases.control)[1].value, cases.input);
}));
