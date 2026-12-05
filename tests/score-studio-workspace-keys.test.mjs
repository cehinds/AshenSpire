// The workspace key table (docs/design/studio-mockup-port.md, task 4.5): no key is bound twice in
// a scope, every action id resolves, and an event finds the entry it presses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import explorerActions from '../tools/score-studio/studio/workspace/config/explorerActions.json' with { type: 'json' };
import keyTable from '../tools/score-studio/studio/workspace/config/keys.json' with { type: 'json' };
import {
    DuplicateKeys,
    FindBinding,
    FindBindings,
    KeyBindings,
    ParseKeys,
} from '../tools/score-studio/studio/workspace/keys/workspaceKeys.js';

const ACTIONS_FILE = fileURLToPath(
    new URL('../tools/score-studio/studio/workspace/keys/keysActions.js', import.meta.url),
);
const ACTION_TABLE = /export const KeyActions = Object\.freeze\(\{([\s\S]*?)\r?\n\}\);/;
const ACTION_NAME = /^ {4}(\w+)[,:]/gm;
const NO_DUPLICATES = [];
const FIRST_LAYOUT = 1;
const THIRD_LAYOUT = 3;
const TYPING = true;
const NOT_TYPING = false;

function pressed(overrides)
{
    return {
        key: '',
        code: '',
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        ...overrides,
    };
}

function actionOf(event, isTyping = NOT_TYPING)
{
    return FindBinding(KeyBindings(), event, isTyping)?.binding.action;
}

test('no key combination is bound twice in a scope', () =>
{
    assert.deepEqual(DuplicateKeys(KeyBindings()), NO_DUPLICATES);
});

test('the duplicate check finds a repeated key', () =>
{
    const repeated = KeyBindings([
        { keys: 'Ctrl+Z', action: 'undo', scope: 'anywhere' },
        { keys: 'ctrl+z', action: 'redo', scope: 'anywhere' },
        { keys: 'Ctrl+Z', action: 'redo', scope: 'outsideText' },
    ]);
    assert.deepEqual(DuplicateKeys(repeated), ['anywhere: ctrl+z']);
});

const SPREAD_EXPLORER_ACTIONS = '...ExplorerKeyActions';

// keysActions.js pulls in the whole Studio, which needs a browser, so its table is read as text.
function declaredActionIds()
{
    const table = ACTION_TABLE.exec(readFileSync(ACTIONS_FILE, 'utf8'))[1];
    const named = [...table.matchAll(ACTION_NAME)].map((match) => match[1]);
    const spreadsExplorer = table.includes(SPREAD_EXPLORER_ACTIONS);
    return spreadsExplorer
        ? [...named, ...Object.keys(explorerActions.keyActions).filter((id) => id[0] !== '$')]
        : named;
}

test('every entry names a scope the table defines', () =>
{
    const scopeNames = Object.entries(keyTable.scopes)
        .filter(([name]) => !name.startsWith('$'))
        .map(([, value]) => value);
    keyTable.entries.forEach((entry) =>
    {
        assert.ok(scopeNames.includes(entry.scope), `${entry.keys}: unknown scope ${entry.scope}`);
    });
});

test('every action id of the table is declared in keysActions.js, and none is unused', () =>
{
    const declared = declaredActionIds();
    const used = new Set(keyTable.entries.map((entry) => entry.action));
    used.forEach((action) =>
    {
        assert.ok(declared.includes(action), `no action ${action} in keysActions.js`);
    });
    declared.forEach((action) =>
    {
        assert.ok(used.has(action), `action ${action} has no key`);
    });
});

test('keys parse into modifiers and a key', () =>
{
    assert.deepEqual(ParseKeys('Ctrl+Shift+Z'), {
        ctrl: true,
        shift: true,
        alt: false,
        key: 'z',
    });
    assert.deepEqual(ParseKeys('F5'), {
        ctrl: false,
        shift: false,
        alt: false,
        key: 'f5',
    });
});

test('undo and redo each have one entry, so a press runs once', () =>
{
    assert.equal(actionOf(pressed({ key: 'z', ctrlKey: true })), 'undo');
    assert.equal(actionOf(pressed({ key: 'y', ctrlKey: true })), 'redo');
    assert.equal(actionOf(pressed({ key: 'Z', ctrlKey: true, shiftKey: true })), 'redo');
    assert.equal(actionOf(pressed({ key: 'z', metaKey: true })), 'undo');
});

test('F5 runs and Shift+F5 is its own entry', () =>
{
    assert.equal(actionOf(pressed({ key: 'F5' })), 'run');
    assert.equal(actionOf(pressed({ key: 'F5', shiftKey: true })), 'stop');
});

test('Ctrl+Alt+digit gives the layout number by key code', () =>
{
    const first = FindBinding(
        KeyBindings(),
        pressed({ key: '¡', code: 'Digit1', ctrlKey: true, altKey: true }),
        NOT_TYPING,
    );
    const third = FindBinding(
        KeyBindings(),
        pressed({ key: '3', code: 'Digit3', ctrlKey: true, altKey: true }),
        NOT_TYPING,
    );
    assert.equal(first.binding.action, 'applyLayout');
    assert.equal(first.argument, FIRST_LAYOUT);
    assert.equal(third.argument, THIRD_LAYOUT);
});

test('a key that leaves text fields alone is skipped while typing, a global one is not', () =>
{
    assert.equal(actionOf(pressed({ key: 'z', ctrlKey: true }), TYPING), undefined);
    assert.equal(actionOf(pressed({ key: 's', ctrlKey: true }), TYPING), 'save');
});

test('a key with extra modifiers is not the plain key', () =>
{
    assert.equal(actionOf(pressed({ key: 'z', ctrlKey: true, altKey: true })), undefined);
    assert.equal(actionOf(pressed({ key: 'Escape' })), 'closeOverlays');
});

test('in the Code view Ctrl+S runs the apply entry first, then Save', () =>
{
    const press = pressed({ key: 's', ctrlKey: true });
    const inCode = FindBindings(KeyBindings(), press, TYPING, true)
        .map((found) => found.binding.action);
    assert.deepEqual(inCode, ['applyCode', 'save']);
});

test('outside the Code view Ctrl+S is only Save', () =>
{
    const press = pressed({ key: 's', ctrlKey: true });
    const elsewhere = FindBindings(KeyBindings(), press, TYPING, false)
        .map((found) => found.binding.action);
    assert.deepEqual(elsewhere, ['save']);
});
