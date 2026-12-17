import mouse from './gestures.json' with { type: 'json' };
import config from './preferences.json' with { type: 'json' };
import table from '../config/keys.json' with { type: 'json' };
import { KeyBindings, ParseKeys } from './workspaceKeys.js';
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';

let active;

function keyId(entry)
{
    return [
        entry.scope,
        entry.action,
        entry.keys,
    ].join(config.join);
}

function normalized(keys)
{
    return JSON.stringify(ParseKeys(keys));
}

/**
 * Capture a chord while keeping normal navigation and text entry available.
 * @param {KeyboardEvent} event Keystroke to record.
 * @returns {?string} Chord, empty for invalid or null while holding modifiers.
 */
export function CaptureChord(event)
{
    if (config.modifiers.includes(event.key))
    {
        return null;
    }
    const ctrl = event.ctrlKey || event.metaKey;
    if (
        (!ctrl && !event.altKey && !/^F\d+$/.test(event.key))
        || event.key === config.tab || event.key === table.keySeparator
    )
    {
        return '';
    }
    const letter = event.key.length === 1
        ? event.key.toUpperCase()
        : event.key;
    return [
        ctrl && config.ctrl,
        event.altKey && config.alt,
        event.shiftKey && config.shift,
        letter,
    ]
        .filter(Boolean).join(table.keySeparator);
}

/**
 * Retain only the intentional scope overlaps defined by the workspace defaults.
 * @param {object[]} entries Current commands.
 * @param {number} index Command being edited.
 * @param {string} keys Proposed chord.
 * @returns {string} Conflict message or empty string.
 */
export function BindingConflict(
    entries,
    index,
    keys,
)
{
    const value = normalized(keys);
    if (config.reserved.some(item => normalized(item) === value))
    {
        return config.invalid;
    }
    const clash = entries.find((entry, other) =>
    {
        if (other === index)
        {
            return false;
        }
        const digit = ParseKeys(entry.keys).key === table.digitKey.name;
        if (digit && /[1-9]$/.test(keys))
        {
            return normalized(keys.replace(/[1-9]$/, table.digitKey.name))
                === normalized(entry.keys);
        }
        return normalized(entry.keys) === value && !(entry.keys === table.entries[other].keys
            && keys === table.entries[index].keys && entry.scope !== entries[index].scope);
    });
    return clash
        ? [config.inUse, config.labels[clash.action]].join(config.join)
        : '';
}

/**
 * Read stored overrides by stable action, scope and factory chord.
 * @returns {object[]} Validated key table.
 */
export function PreferredKeys()
{
    const saved = ReadStoredJson(config.storage, {}) ?? {};
    const entries = table.entries.map(entry =>
    {
        const keys = saved[keyId(entry)];
        return !config.fixed.includes(entry.action) && typeof keys === typeof '' && keys
            ? { ...entry, keys }
            : { ...entry };
    });
    const invalid = entries.some((entry, index) =>
        BindingConflict(
            entries,
            index,
            entry.keys,
        )
    );
    return invalid
        ? structuredClone(table.entries)
        : entries;
}

/**
 * Resolve active bindings lazily and update them immediately on Save.
 * @returns {object} Parsed key bindings.
 */
export function ActiveBindings()
{
    active ??= KeyBindings(PreferredKeys());
    return active;
}

/**
 * Avoid losing edits if this browser cannot persist new shortcuts.
 * @param {object[]} entries Edited key table.
 * @param {string[]} [gestures] Mouse assignments in gesture order.
 * @returns {boolean} Whether the overrides were stored.
 */
export function SaveBindings(entries, gestures)
{
    const overrides = {
        [mouse.storageKey]: gestures ?? ReadStoredJson(config.storage, {})?.[mouse.storageKey],
    };
    entries.forEach((entry, index) =>
    {
        const original = table.entries[index];
        if (entry.keys !== original.keys)
        {
            overrides[keyId(original)] = entry.keys;
        }
    });
    WriteStoredJson(config.storage, overrides);
    if (JSON.stringify(ReadStoredJson(config.storage, null)) !== JSON.stringify(overrides))
    {
        return false;
    }
    active = KeyBindings(entries);
    return true;
}
