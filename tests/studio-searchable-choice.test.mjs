import assert from 'node:assert/strict';
import test from 'node:test';
import { rewardDom } from './helpers/dom.mjs';
import { SearchableChoice, SyncSearchableChoice } from '../tools/score-studio/studio/kit/searchableChoice.js';

function testPicker()
{
    const dom = rewardDom();
    const doc = dom.document;
    const prototype = Object.getPrototypeOf(doc.body);
    Object.defineProperties(prototype, {
        ownerDocument: { get: () => doc },
        parentElement: { get() { return this.parentNode; } },
    });
    prototype.getClientRects = () => [{}];
    prototype.focus = function() { doc.activeElement = this; };
    prototype.select = () => {};
    prototype.setSelectionRange = () => {};
    doc.createDocumentFragment = () => doc.createElement('fragment');
    doc.documentElement = { clientWidth: 800, clientHeight: 600 };
    doc.addEventListener = doc.body.addEventListener.bind(doc.body);
    doc.defaultView = {
        ...dom,
        AbortController,
        requestAnimationFrame: queueMicrotask,
    };
    const render = (current = '', hidden = false) =>
    {
        const select = doc.createElement('select');
        select.options = [
            { value: '', label: 'Default' },
            { value: 'first', label: 'Hammered' },
            { value: 'second', label: 'Brushed' },
        ];
        select.value = current;
        select.hidden = hidden;
        Object.defineProperty(select, 'selectedOptions', {
            get: () => select.options.filter(option => option.value === select.value),
        });
        doc.body.replaceChildren(select);
        const root = SearchableChoice(select, {
            label: 'Finish',
            termsFor: value => value ? ['metal'] : [],
        });
        return { input: root.querySelector('input'), select, root };
    };
    const send = (node, type, key) =>
        node.dispatchEvent(new dom.Event(type, { bubbles: true, cancelable: true, key }));
    return { doc, render, send };
}

test('filtering and cancel leave the stable id alone, Enter commits once and keeps focus', async () =>
{
    const { doc, render, send } = testPicker();
    const { input, select } = render();
    const committed = [];
    select.addEventListener('input', () => committed.push(select.value));
    let replacement;
    select.addEventListener('change', () =>
    {
        committed.push(select.value);
        replacement = render(select.value).input;
        doc.activeElement = doc.body;
    });
    input.focus();
    input.click();
    assert.equal(input.getAttribute('aria-expanded'), 'true');
    input.value = 'metal';
    send(input, 'input');
    assert.equal(doc.body.querySelectorAll('[role="option"]').length, 2);
    send(input, 'keydown', 'ArrowDown');
    send(input, 'keydown', 'ArrowUp');
    send(input, 'keydown', 'Escape');
    assert.equal(input.value, 'Default');
    for (const end of ['blur', 'Enter'])
    {
        input.value = 'absent';
        send(input, 'input');
        send(input, end === 'blur' ? end : 'keydown', end);
        assert.equal(input.value, 'Default');
    }
    assert.deepEqual(committed, []);
    input.value = 'metal';
    send(input, 'input');
    send(input, 'keydown', 'ArrowDown');
    send(input, 'keydown', 'Enter');
    assert.deepEqual(committed, ['second', 'second']);
    await Promise.resolve();
    assert.equal(doc.activeElement, replacement);
    assert.equal(replacement.value, 'Brushed');
});

test('browse and click commits the chosen option without typing', () =>
{
    const { doc, render, send } = testPicker();
    const { input, select } = render();
    input.focus();
    input.click();
    const options = doc.body.querySelectorAll('[role="option"]');
    assert.equal(options.length, select.options.length);
    assert.equal(send(options[1], 'pointerdown'), false);
    options[1].click();
    assert.equal(select.value, 'first');
    assert.equal(input.value, 'Hammered');
    assert.equal(input.getAttribute('aria-expanded'), 'false');
});


test('intentional hidden and disabled selects keep the enhancer hidden or unavailable', () =>
{
    const { render } = testPicker();
    const { input, select, root } = render('', true);
    assert.equal(root.hidden, true);
    input.click();
    assert.equal(input.getAttribute('aria-expanded'), 'false');
    select.hidden = false;
    SyncSearchableChoice(select);
    assert.equal(root.hidden, false);
    input.click();
    assert.equal(input.getAttribute('aria-expanded'), 'true');
    select.disabled = true;
    SyncSearchableChoice(select);
    assert.equal(input.disabled, true);
    assert.equal(input.getAttribute('aria-expanded'), 'false');
    select.disabled = false;
    select.hidden = true;
    SyncSearchableChoice(select);
    assert.equal(root.hidden, true);
    assert.equal(input.disabled, false);
});

test('open choices mirror option replacement and label updates without stealing focus', () =>
{
    const { doc, render, send } = testPicker();
    const { input, select } = render();
    input.focus();
    input.click();
    select.options = [{ value: 'new', label: 'Replacement' }];
    SyncSearchableChoice(select, 'Updated label');
    assert.equal(doc.body.querySelectorAll('[role="option"]').length, 1);
    assert.equal(doc.body.querySelector('[role="option"]').textContent, 'Replacement');
    assert.equal(input.getAttribute('aria-label'), 'Updated label');
    assert.equal(doc.activeElement, input);
    send(select, 'focus');
    assert.equal(doc.activeElement, input);
});


test('removing only a native source disposes its wrapper and popup', () =>
{
    const { doc, render } = testPicker();
    const { input, select, root } = render();
    input.click();
    select.remove();
    SyncSearchableChoice(select);
    assert.equal(root.parentNode, null);
    assert.equal(doc.body.querySelectorAll('[role="combobox"]').length, 0);
    assert.equal(input.getAttribute('aria-expanded'), 'false');
});

test('a choice enhanced in a detached rule row stays mounted and syncs after insertion', () =>
{
    const { doc } = testPicker();
    const row = doc.createElement('div');
    const label = doc.createElement('label');
    const select = doc.createElement('select');
    select.options = [{ value: 'status', label: 'Status' }];
    select.value = 'status';
    Object.defineProperty(select, 'selectedOptions', { get: () => select.options });
    label.append(select);
    row.append(label);
    const host = SearchableChoice(select, { label: 'Match rule' });
    assert.equal(host.parentNode, label);
    assert.equal(host.querySelector('select'), select);
    doc.body.append(row);
    SyncSearchableChoice(select);
    assert.equal(host.querySelector('input').value, 'Status');
    select.remove();
    SyncSearchableChoice(select);
    assert.equal(host.parentNode, null);
});

test('a detached hidden native select produces an initially hidden choice', () =>
{
    const { doc } = testPicker();
    const label = doc.createElement('label');
    const select = doc.createElement('select');
    select.options = [{ value: 'x', label: 'X' }];
    select.value = 'x';
    select.hidden = true;
    Object.defineProperty(select, 'selectedOptions', { get: () => select.options });
    label.append(select);
    const host = SearchableChoice(select, { label: 'Hidden' });
    assert.equal(host.parentNode, label);
    assert.equal(host.hidden, true);
});

test('removing a whole open choice closes its popup without stripping its detached row', () =>
{
    const { render } = testPicker();
    const { input, select, root } = render();
    input.click();
    assert.equal(input.getAttribute('aria-expanded'), 'true');
    root.remove();
    SyncSearchableChoice(select);
    assert.equal(input.getAttribute('aria-expanded'), 'false');
    assert.equal(select.parentElement, root);
});
