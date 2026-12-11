// Live Game rules settings: the hand feel defaults are today's hand, a changed section updates
// balance and tells the screen without a reload, and a Tune in place edit reaches the section.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/live-config-cases.json' with { type: 'json' };
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { balance } from '../src/content/balance.js';
import {
    ApplyConfigChange,
    BalanceNameOf,
    CreateConfigPatcher,
} from '../src/dev/studioDebugConfig.js';
import { ApplyConfigEdit } from '../tools/score-studio/studio/playDebug/liveConfigEdit.js';
import { ChangedSections } from '../tools/score-studio/studio/playDebug/liveConfigSync.js';

const { liveConfig } = protocol;
const FIRST = 0;
const ONE = 1;
const TWO = 2;

function fakeWindow()
{
    const events = [];
    return {
        events,
        CustomEvent: class
        {
            constructor(type)
            {
                this.type = type;
            }
        },
        dispatchEvent: (event) => events.push(event.type),
    };
}

function settingsAfter(change)
{
    return {
        ...Object.fromEntries(Object.entries(balance.handFeel)),
        ...change,
    };
}

test('the hand feel defaults are today\'s hand', () =>
{
    Object.entries(cases.defaults).forEach(([name, value]) =>
    {
        assert.equal(balance[cases.balanceName][name], value, name);
    });
});

test('a settings key names its balance entry', () =>
{
    assert.equal(BalanceNameOf(cases.settingsKey), cases.balanceName);
    cases.badKeys.forEach((key) =>
    {
        const name = BalanceNameOf(key);
        assert.ok(name === null || balance[name] === undefined, key);
    });
});

test('a configChanged message updates balance and re-renders without a reload', () =>
{
    const win = fakeWindow();
    const refreshed = [];
    const entry = balance[cases.balanceName];
    const before = { ...entry };
    try
    {
        const patcher = CreateConfigPatcher({
            win,
            screen: () => ({ Refresh: () => refreshed.push(ONE) }),
        });
        patcher.handlers[liveConfig.toGame.changed]({
            changes: [{ key: cases.settingsKey, value: settingsAfter(cases.change) }],
        });
        assert.equal(balance[cases.balanceName], entry);
        assert.equal(entry.selectedScale, cases.change.selectedScale);
        assert.equal(entry.extraLiftCardHeights, cases.change.extraLiftCardHeights);
        assert.deepEqual(win.events, [liveConfig.refreshEvent]);
        assert.equal(refreshed.length, ONE);
    }
    finally
    {
        ApplyConfigChange({ key: cases.settingsKey, value: before });
    }
    assert.equal(entry.selectedScale, cases.defaults.selectedScale);
});

test('a message that names no setting changes nothing and announces nothing', () =>
{
    const win = fakeWindow();
    const patcher = CreateConfigPatcher({ win });
    patcher.handlers[liveConfig.toGame.changed]({
        changes: [{ key: cases.badKeys[FIRST], value: { a: ONE } }],
    });
    assert.deepEqual(win.events, []);
});

test('a Tune in place edit is written into the section and marks it changed', async () =>
{
    const root = { ...cases.defaults };
    const calls = [];
    const store = {
        Load: async (key) => calls.push(['load', key]),
        Root: () => root,
        MarkChanged: (key) => calls.push(['changed', key]),
    };
    const edit = { key: cases.settingsKey, ...cases.tuneEdit };
    assert.equal(await ApplyConfigEdit(store, edit), true);
    assert.equal(root.selectedScale, cases.tuneEdit.value);
    assert.deepEqual(calls.at(-ONE), ['changed', cases.settingsKey]);
    const missing = { key: cases.settingsKey, path: cases.missingPath, value: ONE };
    assert.equal(await ApplyConfigEdit(store, missing), false);
    assert.equal(await ApplyConfigEdit(null, edit), false);
});

test('Studio sends only the sections that changed since the last send', () =>
{
    const sent = new Map();
    const first = ChangedSections(cases.syncFiles, sent);
    assert.equal(first.length, TWO);
    first.forEach((change) => sent.set(change.key, change.text));
    assert.deepEqual(ChangedSections(cases.syncFiles, sent), []);
    const edited = cases.syncFiles.map((file, index) => (
        index === FIRST
            ? { ...file, text: '{"x":9}' }
            : file
    ));
    const again = ChangedSections(edited, sent);
    assert.equal(again.length, ONE);
    assert.deepEqual(again[FIRST].value, { x: 9 });
});
