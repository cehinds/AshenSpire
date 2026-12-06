// BindControls wires binding rows in order, with args, delegates, unbind and clear errors.
import test from 'node:test';
import assert from 'node:assert/strict';

const fixture = {
    saveId: 'btn-save',
    listId: 'deck-list',
    missingId: 'btn-missing',
    rowSelector: '[data-row]',
    click: 'click',
    change: 'change',
    globalName: 'fakeGlobal',
    unknownGlobal: 'noSuchGlobal',
    escape: 'Escape',
    enter: 'Enter',
    slot: 'A',
    eventPath: 'events.saved',
    selectorAllPath: 'selectors.rows',
};

class FakeElement
{
    constructor(
        id,
        parent = null,
        matches = [],
    )
    {
        this.id = id;
        this.parent = parent;
        this.matchList = matches;
        this.listeners = [];
    }

    addEventListener(type, listener)
    {
        this.listeners.push({
            type,
            listener,
        });
    }

    removeEventListener(type, listener)
    {
        this.listeners = this.listeners.filter(entry =>
            entry.type !== type || entry.listener !== listener);
    }

    dispatch(type, target = this)
    {
        this.listeners
            .filter(entry => entry.type === type)
            .forEach(entry => entry.listener({ target }));
    }

    closest(selector)
    {
        let node = this;
        while (node && !node.matchList.includes(selector))
        {
            node = node.parent;
        }
        return node;
    }

    contains(node)
    {
        let current = node;
        while (current && current !== this)
        {
            current = current.parent;
        }
        return current === this;
    }
}

function fakePage()
{
    const save = new FakeElement(fixture.saveId);
    const list = new FakeElement(fixture.listId);
    const row = new FakeElement(
        null,
        list,
        [fixture.rowSelector],
    );
    const byId = new Map([
        [save.id, save],
        [list.id, list],
    ]);
    globalThis.document = {
        getElementById: id => byId.get(id) ?? null,
        querySelector: () => null,
    };
    return {
        save,
        list,
        row,
    };
}

const { BindControls } = await import('../tools/score-studio/studio/kit/controlBinder.js');

test('BindControls binds rows in order, passes args, and unbinds', () =>
{
    const { save } = fakePage();
    const calls = [];
    const actions = {
        first: () => calls.push('first'),
        second: (event, slot) => calls.push(`second:${slot}`),
    };
    const rows = [
        {
            id: fixture.saveId,
            event: fixture.click,
            action: 'first',
        },
        {
            id: fixture.saveId,
            event: fixture.click,
            action: 'second',
            args: ['A'],
        },
    ];
    const unbind = BindControls(rows, actions);
    const firstListener = save.listeners[0].listener;
    assert.equal(
        firstListener,
        actions.first,
        'a row without args binds the action',
    );
    save.dispatch(fixture.click);
    assert.deepEqual(calls, ['first', 'second:A']);
    unbind();
    assert.equal(save.listeners.length, 0);
});

test('BindControls delegates to the matching child inside its root', () =>
{
    const { list, row } = fakePage();
    const matches = [];
    const rows = [
        {
            event: fixture.click,
            delegate: fixture.rowSelector,
            action: 'pick',
        },
    ];
    const actions = { pick: (event, match) => matches.push(match) };
    BindControls(
        rows,
        actions,
        { root: list },
    );
    list.dispatch(fixture.click, row);
    list.dispatch(fixture.click, list);
    assert.deepEqual(matches, [row]);
});

test('BindControls throws on an unknown action or a missing element', () =>
{
    fakePage();
    const row = {
        id: fixture.missingId,
        event: fixture.click,
        action: 'go',
    };
    assert.throws(() => BindControls([row], {}), /unknown action: go/);
    assert.throws(() => BindControls([row], { go: () => null }), /btn-missing/);
    const optional = {
        ...row,
        optional: true,
    };
    assert.doesNotThrow(() => BindControls([optional], { go: () => null }));
});

test('BindControls resolves an idPath through the module id table', () =>
{
    const { save } = fakePage();
    const actions = { save: () => null };
    const row = {
        idPath: 'save',
        event: fixture.click,
        action: 'save',
    };
    const ids = { save: fixture.saveId };
    BindControls(
        [row],
        actions,
        { ids },
    );
    assert.equal(save.listeners[0].listener, actions.save);
    assert.throws(() => BindControls([row], actions), /unknown id path: save/);
});

test('BindControls reads a dotted idPath inside the id table', () =>
{
    const { save } = fakePage();
    const actions = { save: () => null };
    const rows = [
        {
            idPath: 'toolbar.save',
            event: fixture.click,
            action: 'save',
        },
    ];
    const ids = {
        toolbar: {
            save: fixture.saveId,
        },
    };
    BindControls(
        rows,
        actions,
        { ids },
    );
    assert.equal(save.listeners[0].listener, actions.save);
});

test('BindControls binds an idListPath row once per listed id, in order', () =>
{
    const { save, list } = fakePage();
    const actions = { refresh: () => null };
    const rows = [
        {
            idListPath: 'filters.changeIds',
            event: fixture.change,
            action: 'refresh',
        },
    ];
    const ids = {
        filters: {
            changeIds: [
                fixture.listId,
                fixture.saveId,
            ],
        },
    };
    BindControls(
        rows,
        actions,
        { ids },
    );
    assert.equal(list.listeners[0].type, fixture.change);
    assert.equal(save.listeners[0].listener, actions.refresh);
});

test('BindControls binds a selectorAll row to every match, and throws when none match', () =>
{
    const { save, list } = fakePage();
    globalThis.document.querySelectorAll = () => [save, list];
    const actions = { pick: () => null };
    const row = {
        selectorAll: fixture.rowSelector,
        event: fixture.click,
        action: 'pick',
    };
    BindControls([row], actions);
    assert.equal(save.listeners[0].listener, actions.pick);
    assert.equal(list.listeners[0].listener, actions.pick);
    globalThis.document.querySelectorAll = () => [];
    assert.throws(() => BindControls([row], actions), /matches no element/);
});

test('BindControls checks an optional row that matches nothing for its action and event', () =>
{
    fakePage();
    globalThis.document.querySelectorAll = () => [];
    const row = {
        selectorAll: fixture.rowSelector,
        event: fixture.click,
        action: 'missing',
        optional: true,
    };
    assert.throws(() => BindControls([row], {}), /unknown action: missing/);
    const { event, ...noEvent } = row;
    const actions = { missing: () => null };
    assert.throws(() => BindControls([noEvent], actions), /has no event/);
    assert.equal(typeof event, 'string');
});

test('BindControls binds a global row to that page-wide object, with capture', t =>
{
    const { save } = fakePage();
    const page = new FakeElement(null);
    const captures = [];
    page.addEventListener = (type, listener, capture) =>
    {
        captures.push(capture);
        page.listeners.push({
            type,
            listener,
        });
    };
    globalThis[fixture.globalName] = page;
    t.after(() =>
    {
        delete globalThis[fixture.globalName];
    });
    const actions = { close: () => null };
    const rows = [
        {
            global: fixture.globalName,
            event: fixture.click,
            action: 'close',
            capture: true,
        },
    ];
    BindControls(rows, actions);
    assert.equal(page.listeners[0].listener, actions.close);
    assert.deepEqual(captures, [true]);
    const unknown = {
        ...rows[0],
        global: fixture.unknownGlobal,
        optional: true,
    };
    assert.throws(() => BindControls([unknown], actions), /unknown global: noSuchGlobal/);
    assert.equal(save.listeners.length, 0);
});

test('BindControls runs a key row only for that key', () =>
{
    const { save } = fakePage();
    const calls = [];
    const actions = { close: (event, slot) => calls.push(`${event.key}:${slot}`) };
    const rows = [
        {
            id: fixture.saveId,
            event: fixture.click,
            action: 'close',
            key: fixture.escape,
            args: [fixture.slot],
        },
    ];
    BindControls(rows, actions);
    const listener = save.listeners[0].listener;
    listener({ key: fixture.enter });
    listener({ key: fixture.escape });
    assert.deepEqual(calls, [`${fixture.escape}:${fixture.slot}`]);
});

test('BindControls refuses a delegate row with key or capture', () =>
{
    fakePage();
    const actions = { pick: () => null };
    const row = {
        id: fixture.listId,
        event: fixture.click,
        delegate: fixture.rowSelector,
        action: 'pick',
    };
    const withKey = {
        ...row,
        key: fixture.escape,
    };
    const withCapture = {
        ...row,
        capture: true,
    };
    assert.throws(() => BindControls([withKey], actions), /cannot combine delegate/);
    assert.throws(() => BindControls([withCapture], actions), /cannot combine delegate/);
});

test('BindControls fills <field>Path fields from the id table', () =>
{
    const { save, list } = fakePage();
    const actions = { saved: () => null };
    const row = {
        id: fixture.saveId,
        eventPath: fixture.eventPath,
        action: 'saved',
    };
    const ids = {
        events: { saved: fixture.change },
        selectors: { rows: fixture.rowSelector },
    };
    BindControls(
        [row],
        actions,
        { ids },
    );
    assert.equal(save.listeners[0].type, fixture.change);
    assert.throws(() => BindControls([row], actions), /unknown path: events.saved/);
    const seen = [];
    globalThis.document.querySelectorAll = selector =>
    {
        seen.push(selector);
        return [list];
    };
    const allRow = {
        selectorAllPath: fixture.selectorAllPath,
        event: fixture.click,
        action: 'saved',
    };
    BindControls(
        [allRow],
        actions,
        { ids },
    );
    assert.deepEqual(seen, [fixture.rowSelector]);
    assert.equal(list.listeners[0].listener, actions.saved);
});
