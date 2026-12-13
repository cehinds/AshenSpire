import {
    WorldOverlay,
    WorldPresetProblems,
    WorldPresetSchema as schema,
} from '../../../engineAdapter.js';
import config from './profiles.json' with { type: 'json' };

const { words } = config;
const issue = (...parts) => parts.join(schema.join);

/**
 * Validate encounter references and availability in each pool.
 * @param {object} data Preset library.
 * @param {Array} encounters Available encounters.
 * @param {object} lore Indexed source passages.
 * @returns {Array} Result rows.
 */
export function ChoiceProblems(
    data,
    encounters,
    lore,
)
{
    const errors = WorldPresetProblems(data);
    if (errors.length)
    {
        return errors;
    }
    const { groups, known } = groupPools(encounters);
    for (const [name, layer] of Object.entries(data.profiles.content))
    {
        if (lore && Object.keys(layer.passages ?? {}).some(id => !Object.hasOwn(lore, id)))
        {
            errors.push([name, words.unknownLore].join(schema.join));
        }
        const excluded = new Set(layer.excluded ?? []);
        const missing = [...excluded].filter(id => !known.has(id));
        errors.push(...missing.map(id =>
            issue(
                name,
                words.unknown,
                id,
            )
        ));
        validatePools(
            groups,
            excluded,
            name,
            errors,
        );
    }
    return errors;
}

export class ProfileHistory
{
    past = [];
    future = [];

    constructor(source)
    {
        this.saved = source;
        this.value = structuredClone(source);
    }

    Update(change)
    {
        const next = structuredClone(this.value);
        change(next);
        if (JSON.stringify(next) !== JSON.stringify(this.value))
        {
            this.past.push(this.value);
            this.future.length = 0;
            this.value = next;
        }
    }

    Step(undo)
    {
        const from = undo
            ? this.past
            : this.future;
        const to = undo
            ? this.future
            : this.past;
        if (from.length)
        {
            to.push(this.value);
            this.value = from.pop();
        }
    }

    get dirty()
    {
        return JSON.stringify(this.saved) !== JSON.stringify(this.value);
    }
}

/**
 * Describe saved edits and runtime impacts for review.
 * @param {object} saved Saved library.
 * @param {object} next Pending changes.
 * @param {object} defaults Base settings for each table.
 * @returns {Array} Result rows.
 */
export function ProfileDiff(
    saved,
    next,
    defaults = {},
)
{
    const lines = [];
    const text = displayValue;
    for (const [mode, title] of Object.entries(schema.modes))
    {
        if (saved.active[mode] !== next.active[mode])
        {
            lines.push([
                title,
                saved.active[mode] || config.options.base,
                next.active[mode] || config.options.base,
            ]);
        }
        effectiveChanges(
            lines,
            saved,
            next,
            defaults,
            mode,
            text,
        );
        storedChanges(
            lines,
            saved,
            next,
            mode,
            title,
            text,
        );
    }
    return lines;
}

function changedValues(
    lines,
    before,
    after,
    name,
    mode,
    text,
)
{
    for (const field of schema.fields.filter(item => item.mode === mode))
    {
        const current = before[name]?.[field.key];
        const proposed = after[name]?.[field.key];
        if (
            JSON.stringify(current) !== JSON.stringify(proposed)
        )
        {
            lines.push([
                [name, field.label].join(schema.join),
                text(current),
                text(proposed),
            ]);
        }
    }
}

function effectiveChanges(
    lines,
    saved,
    next,
    defaults,
    mode,
    text,
)
{
    for (const field of schema.fields.filter(row => row.mode === mode))
    {
        const base = defaults[field.table] ?? {};
        const from = WorldOverlay(
            saved,
            field.table,
            base,
        )[field.key];
        const to = WorldOverlay(
            next,
            field.table,
            base,
        )[field.key];
        if (JSON.stringify(from) !== JSON.stringify(to))
        {
            lines.push([
                [words.effective, field.label].join(schema.join),
                text(from),
                text(to),
            ]);
        }
    }
}

function groupPools(encounters)
{
    const known = new Set(encounters.map(row => row.id));
    const groups = new Map();
    for (const row of encounters)
    {
        const key = [row.seat, row.pool].join(config.slug);
        const ids = groups.get(key) ?? [];
        ids.push(row.id);
        groups.set(key, ids);
    }
    return { groups, known };
}

function storedChanges(
    lines,
    saved,
    next,
    mode,
    title,
    text,
)
{
    const before = saved.profiles[mode];
    const after = next.profiles[mode];
    for (const name of new Set([...Object.keys(before), ...Object.keys(after)]))
    {
        if (Object.hasOwn(before, name) !== Object.hasOwn(after, name))
        {
            lines.push([
                title,
                Object.hasOwn(before, name)
                    ? name
                    : config.empty,
                Object.hasOwn(after, name)
                    ? name
                    : config.empty,
            ]);
        }
        changedValues(
            lines,
            before,
            after,
            name,
            mode,
            text,
        );
    }
}

function displayValue(value)
{
    if (Array.isArray(value))
    {
        return value.join(config.join);
    }
    if (value && typeof value === typeof {})
    {
        return Object.entries(value).map(pair => pair.join(schema.join)).join(config.join);
    }
    return String(value ?? config.empty);
}

function validatePools(
    groups,
    excluded,
    name,
    errors,
)
{
    for (const [key, ids] of groups)
    {
        if (ids.every(id => excluded.has(id)))
        {
            errors.push(issue(
                name,
                words.emptyPool,
                key,
            ));
        }
    }
}
