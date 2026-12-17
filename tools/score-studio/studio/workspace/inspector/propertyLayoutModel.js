import config from '../config/propertyLayout.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';

const current = new Map();

function keyOf(workspace, kind)
{
    return config.storageKey + JSON.stringify([workspace, kind]);
}

function stored(key, fallback)
{
    return current.get(key) ?? ReadStoredJson(key, fallback);
}

function save(key, value)
{
    current.set(key, value);
    WriteStoredJson(key, value);
    return JSON.stringify(ReadStoredJson(key, null)) === JSON.stringify(value);
}

function existingRows(rows, saved)
{
    const remaining = new Map(rows.map(row => [row.id, row]));
    const visible = [];
    for (const entry of saved)
    {
        const row = remaining.get(entry?.id);
        if (row)
        {
            visible.push({
                ...row,
                hidden: entry.hidden === true,
            });
            remaining.delete(row.id);
        }
    }
    return [...visible, ...remaining.values()];
}

/**
 * Resolves the current controls against a preference saved before fields came or went.
 * @param {object[]} rows Groups present in this dock.
 * @param {object[]} saved Previous group order and visibility.
 * @returns {object[]} Editable copies without missing or duplicate groups.
 */
export function ArrangeGroups(rows, saved)
{
    const defaults = rows.map(row => ({ ...row, hidden: false }));
    return Array.isArray(saved)
        ? existingRows(defaults, saved)
        : defaults;
}

/**
 * Moves a group to the target's slot without changing the caller's array.
 * @param {object[]} rows Groups in their current order.
 * @param {number} from Source index.
 * @param {number} to Destination index.
 * @returns {object[]} Groups in the requested order.
 */
export function MoveGroup(rows, from, to)
{
    const moved = [...rows];
    if (from >= 0 && from < rows.length && to >= 0 && to < rows.length)
    {
        const [entry] = moved.splice(from, 1);
        moved.splice(to, 0, entry);
    }
    return moved;
}

/** @returns {string} Preferred pin behavior for explicit Edit. */
export function PinPolicy()
{
    const policy = stored(config.storageKey, config.pin.default);
    return config.pin.choices.some(option => option.value === policy)
        ? policy
        : config.pin.default;
}

/**
 * Reads personal layout preferences without including them in a game document.
 * @param {string} workspace Current saved workspace.
 * @param {string} kind Inspector target kind.
 * @returns {object} Preferences by group container.
 */
export function LayoutFor(workspace, kind)
{
    return stored(keyOf(workspace, kind), {});
}

/**
 * Keeps preferences for temporarily undocked controls when the user edits other groups.
 * @param {object} context Inspector scope and groups.
 * @param {object} draft Modal result containing only display preferences.
 * @returns {boolean} True if both settings survived a storage round trip.
 */
export function SaveLayout(context, draft)
{
    const { workspace, kind } = context;
    const previous = LayoutFor(workspace, kind);
    const next = draft.reset ? {} : { ...previous };
    for (const [key, rows] of Object.entries(draft.groups))
    {
        if (key === config.scopes.fields)
        {
            continue;
        }
        const ids = new Set(rows.map(row => row.id));
        const missing = !draft.reset && Array.isArray(previous[key])
            ? previous[key].filter(row => row?.id && !ids.has(row.id))
            : [];
        next[key] = rows.map(({ id, hidden }) => ({ id, hidden })).concat(missing);
    }
    if (draft.design)
    {
        const groups = { ...previous.design?.groups, ...draft.design.groups };
        next.design = structuredClone({ ...draft.design, groups });
    }
    const layoutSaved = save(keyOf(workspace, kind), next);
    return save(config.storageKey, draft.pin) && layoutSaved;
}
