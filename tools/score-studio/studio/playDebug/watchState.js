// What the Watch pane shows: the latest snapshot and the one before it (for change highlights),
// and the pinned fields and sums, which the browser keeps per project.
import config from './playWatch.json' with { type: 'json' };
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../studioEnv.js';
import { EvaluateExpression } from './watchExpression.js';
import { WatchTree } from './watchTree.js';
import { ValueAtPath } from './breakpointRules.js';
import { ScopedKey } from './playWatchScope.js';

const STORAGE_KEY = ScopedKey(config.storage.pinned);
const NO_PINS = [];
const NO_TREE = {};
const NO_TEXT = '';
const LIST_JOIN = ', ';
const ROUND_TO = 100;
const listeners = new Set();
const state = {
    snapshot: null,
    tree: NO_TREE,
    previousTree: NO_TREE,
    pins: null,
    located: null,
    locateCount: 0,
};

function pins()
{
    if (state.pins === null)
    {
        const stored = ReadStoredJson(STORAGE_KEY, NO_PINS);
        state.pins = Array.isArray(stored)
            ? stored
            : [...NO_PINS];
    }
    return state.pins;
}

function notify()
{
    listeners.forEach((listener) => listener());
}

function savePins()
{
    WriteStoredJson(STORAGE_KEY, pins());
    notify();
}

function same(left, right)
{
    return JSON.stringify(left) === JSON.stringify(right);
}

/** Calls the listener whenever the snapshot or the pins change; returns the remover. */
export function SubscribeWatch(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Takes a new snapshot; the one before it is kept so changed values can be lit. */
export function SetWatchSnapshot(snapshot)
{
    state.previousTree = state.tree;
    state.snapshot = snapshot;
    state.tree = WatchTree(snapshot);
    notify();
}

/** Forgets the fight, for a new game. */
export function ResetWatch()
{
    state.located = null;
    state.snapshot = null;
    state.tree = NO_TREE;
    state.previousTree = NO_TREE;
    notify();
}

/** The latest snapshot, or null before a fight shows. */
export function WatchSnapshotNow()
{
    return state.snapshot;
}

/** True when the value at this path differs from the one in the snapshot before. */
export function IsWatchChanged(path)
{
    return !same(ValueAtPath(state.previousTree, path), ValueAtPath(state.tree, path));
}

function formatted(value)
{
    if (Array.isArray(value))
    {
        return value.join(LIST_JOIN);
    }
    return typeof value === 'number'
        ? String(Math.round(value * ROUND_TO) / ROUND_TO)
        : String(value);
}

/** The pinned expressions as { expression, ok, text, changed }, in the order pinned. */
export function PinnedValues()
{
    return pins().map((expression) =>
    {
        const now = EvaluateExpression(expression, state.tree);
        const before = EvaluateExpression(expression, state.previousTree);
        return {
            expression,
            ok: now.ok,
            text: now.ok
                ? formatted(now.value)
                : NO_TEXT,
            changed: now.ok && before.ok && !same(now.value, before.value),
        };
    });
}

/** Pins an expression; false when it is already pinned or too many are. */
export function PinExpression(text)
{
    const expression = text.trim();
    if (!expression || pins().includes(expression) || pins().length >= config.watch.maxPins)
    {
        return false;
    }
    pins().push(expression);
    savePins();
    return true;
}

/** True when the expression can be read against the state of the game now. */
export function CanReadExpression(text)
{
    return EvaluateExpression(text, state.tree).ok || state.snapshot === null;
}

/** Unpins an expression. */
export function UnpinExpression(text)
{
    state.pins = pins().filter((expression) => expression !== text);
    savePins();
}

/** True when this path is pinned as it stands. */
export function IsPinned(path)
{
    return pins().includes(path);
}

/** Lights the Watch row at this path (the object just picked in the game) and scrolls to it. */
export function LocateWatchPath(path)
{
    state.located = path;
    state.locateCount += 1;
    notify();
}

/** The path of the row lit for the picked object, or null. */
export function LocatedWatchPath()
{
    return state.located;
}

/** Counts the rows lit so far; a pane scrolls to the lit row once for each count it has not seen. */
export function LocateCount()
{
    return state.locateCount;
}

/** The value at this path in the latest snapshot, or undefined. */
export function WatchValueAt(path)
{
    return ValueAtPath(state.tree, path);
}
