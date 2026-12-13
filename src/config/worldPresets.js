// Resolve each independent layer at game startup. The original tables remain immutable.
import library from '../../games/ashenspire/tuning/worldPresets.json' with { type: 'json' };
import schema from './worldPresets.json' with { type: 'json' };

const {
    fields,
    modes,
    integer,
    ids,
    errors,
    join,
} = schema;
const record = value => value !== null && typeof value === typeof {} && !Array.isArray(value);

function valid(field, value)
{
    if (field.type === schema.passages)
    {
        return record(value)
            && Object.entries(value).every(([key, text]) =>
                key.trim() && typeof text === typeof '' && text.trim() && text.length <= field.max
            );
    }
    if (field.type === integer)
    {
        return Number.isSafeInteger(value) && value >= field.min && value <= field.max;
    }
    if (field.type === ids)
    {
        return Array.isArray(value) && value.every(id => typeof id === typeof '' && id.trim())
            && new Set(value).size === value.length;
    }
    return typeof value === schema.boolean;
}

/**
 * Reject invalid selections, unknown keys and out-of-range values.
 * @param {object} data Preset library.
 * @returns {Array} Result rows.
 */
export function WorldPresetProblems(data)
{
    if (!record(data?.active) || !record(data.profiles) || data.version !== 1)
    {
        return [errors.invalid];
    }
    const problems = [];
    for (const [mode, label] of Object.entries(modes))
    {
        const list = data.profiles[mode];
        const choice = data.active[mode];
        if (!record(list) || typeof choice !== typeof '' || choice && !Object.hasOwn(list, choice))
        {
            problems.push([
                label,
                errors.missing,
                choice,
            ].join(join));
            continue;
        }
        checkProfiles(
            list,
            mode,
            label,
            problems,
        );
    }
    return problems;
}

/**
 * Resolve overrides into a copy only when a field changes.
 * @param {object} data Preset library.
 * @param {string} table Destination key.
 * @param {object} base Original settings.
 * @returns {object} Resolved settings or editor callbacks.
 */
export function WorldOverlay(
    data,
    table,
    base,
)
{
    let result = base;
    for (const field of fields)
    {
        if (field.table !== table)
        {
            continue;
        }
        const name = data.active[field.mode];
        if (!name || !Object.hasOwn(data.profiles[field.mode], name))
        {
            continue;
        }
        const profile = data.profiles[field.mode][name];
        if (Object.hasOwn(profile, field.key) && valid(field, profile[field.key]))
        {
            result = { ...result, [field.key]: profile[field.key] };
        }
    }
    return result;
}

export const WorldTables = schema.tables;
const active = WorldPresetProblems(library).length
    ? null
    : library;

/**
 * Apply the game startup selection to a tuning table.
 * @param {string} table Destination key.
 * @param {object} base Original settings.
 * @returns {object} Resolved settings or editor callbacks.
 */
export function ApplyWorldPreset(table, base)
{
    return active
        ? WorldOverlay(
            active,
            table,
            base,
        )
        : base;
}

const blocked = new Set(ApplyWorldPreset(WorldTables.availability, {}).excluded ?? []);

/**
 * Retain a playable pool when no eligible entries remain.
 * @param {Array} pool Eligible encounters.
 * @returns {Array} Result rows.
 */
export function WorldEncounters(pool)
{
    if (!blocked.size)
    {
        return pool;
    }
    const eligible = pool.filter(row => !blocked.has(row.id));
    return eligible.length
        ? eligible
        : pool;
}

function checkProfiles(
    list,
    mode,
    label,
    problems,
)
{
    for (const [name, values] of Object.entries(list))
    {
        if (!name.trim() || !record(values))
        {
            problems.push([label, errors.name].join(join));
            continue;
        }
        for (const [key, value] of Object.entries(values))
        {
            const field = fields.find(row => row.mode === mode && row.key === key);
            if (!field || !valid(field, value))
            {
                problems.push(
                    [
                        label,
                        name,
                        field?.label ?? key,
                        field
                            ? errors.range
                            : errors.unknown,
                    ]
                        .join(join),
                );
            }
        }
    }
}

/**
 * Compose the runtime map shapes without changing the authored generator contract.
 * @param {object} maps Original shapes by act.
 * @returns {object} Active shapes, preserving the original references for default worlds.
 */
export function WorldMapConfigs(maps)
{
    if (!active?.active.content)
    {
        return maps;
    }
    return Object.fromEntries(Object.entries(maps).map(([act, shape]) =>
        [act, ApplyWorldPreset(WorldTables.map, shape)]
    ));
}
