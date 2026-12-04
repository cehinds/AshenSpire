// Customize toolbar's model (docs/design/studio-mockup-port.md, area B): which parts of row B
// show, their order, what is kept in the browser and the reset.
import test from 'node:test';
import assert from 'node:assert/strict';
import rowB from '../tools/score-studio/studio/workspace/config/rowB.json' with { type: 'json' };
import workspaceConfig from '../tools/score-studio/studio/workspace/config/workspace.json' with { type: 'json' };

const DATA = new Map();
globalThis.location ??= { hostname: 'localhost', pathname: '/', search: '' };
globalThis.localStorage = {
    getItem: key => DATA.get(key) ?? null,
    setItem: (key, value) => DATA.set(key, String(value)),
};
const {
    CustomizableKeys,
    DefaultToolbarPrefs,
    IsPartShown,
    LoadToolbarPrefs,
    NormalizeToolbarPrefs,
    SaveToolbarPrefs,
    WithPartMoved,
    WithPartShown,
} = await import('../tools/score-studio/studio/workspace/gallery/rowBToolbarPrefs.js');

const STORAGE_KEY = `${workspaceConfig.storageKey}${rowB.customize.storageSuffix}`;
const SEARCH = 'search';
const FILTER = 'filter';
const HISTORY = 'history';
const SPACER = 'spacer';

test('the default shows every part in the mockup order', () =>
{
    const prefs = DefaultToolbarPrefs();
    assert.deepEqual(prefs.order, rowB.toolbarOrder.keys);
    assert.deepEqual(prefs.hidden, []);
    rowB.customize.parts.forEach(key => assert.ok(IsPartShown(prefs, key)));
});

test('every listed part is a control of the row', () =>
{
    rowB.customize.parts.forEach(key => assert.ok(rowB.toolbarOrder.keys.includes(key)));
});

test('hiding and showing a part changes only that part', () =>
{
    const base = DefaultToolbarPrefs();
    const hidden = WithPartShown(base, SEARCH, false);
    assert.ok(!IsPartShown(hidden, SEARCH));
    assert.deepEqual(hidden.order, base.order);
    assert.deepEqual(base.hidden, []);
    assert.deepEqual(WithPartShown(hidden, SEARCH, true).hidden, []);
});

test('a key that cannot be hidden is ignored', () =>
{
    const base = DefaultToolbarPrefs();
    assert.deepEqual(WithPartShown(base, SPACER, false).hidden, []);
});

test('moving a part among the listed ones keeps the others where they were', () =>
{
    const base = DefaultToolbarPrefs();
    const listed = CustomizableKeys(base);
    const moved = WithPartMoved(base, listed.indexOf(FILTER), listed.indexOf(HISTORY));
    const { order } = moved;
    assert.ok(order.indexOf(FILTER) < order.indexOf(HISTORY));
    assert.equal(order.indexOf(SPACER), base.order.indexOf(SPACER));
    assert.deepEqual([...order].sort(), [...base.order].sort());
});

test('normalizing drops unknown keys and adds parts the order lacks', () =>
{
    const prefs = NormalizeToolbarPrefs({
        order: [FILTER, 'gone', FILTER, SEARCH],
        hidden: [SEARCH, 'gone', SPACER],
    });
    assert.deepEqual(prefs.order.slice(0, 2), [FILTER, SEARCH]);
    assert.deepEqual([...prefs.order].sort(), [...rowB.toolbarOrder.keys].sort());
    assert.deepEqual(prefs.hidden, [SEARCH]);
    assert.deepEqual(NormalizeToolbarPrefs('nonsense'), DefaultToolbarPrefs());
});

test('the choice is kept and restored, and reset goes back to the default', () =>
{
    DATA.clear();
    const chosen = WithPartShown(DefaultToolbarPrefs(), SEARCH, false);
    SaveToolbarPrefs(chosen);
    assert.ok(DATA.has(STORAGE_KEY));
    assert.deepEqual(LoadToolbarPrefs(), chosen);
    SaveToolbarPrefs(DefaultToolbarPrefs());
    assert.deepEqual(LoadToolbarPrefs(), DefaultToolbarPrefs());
});

test('unreadable storage gives the default', () =>
{
    DATA.clear();
    DATA.set(STORAGE_KEY, '{not json');
    assert.deepEqual(LoadToolbarPrefs(), DefaultToolbarPrefs());
});
