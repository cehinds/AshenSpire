import config from './battleValidation.json' with { type: 'json' };

const { schemas, limits, words, separator } = config;
const text = value => typeof value === typeof '' && Boolean(value.trim());
const positive = value => Number.isFinite(value) && value > 0;
const integer = value => Number.isSafeInteger(value) && value > 0;
const list = value => Array.isArray(value) && value.length > 0;
const record = value => value && typeof value === typeof {} && !Array.isArray(value);
const id = value => text(value) && /^[A-Za-z0-9_-]+$/.test(value);
const checks = {
    text,
    id,
    positive,
    integer,
    list,
    natural: value => Number.isSafeInteger(value) && value >= 0,
    unique: value => Array.isArray(value) && value.every(text)
        && value.length === new Set(value).size,
    flag: value => typeof value === typeof true,
    chance: value => Number.isFinite(value) && value >= 0 && value <= 1,
    percent: value => Number.isFinite(value) && value >= 0 && value <= limits.percent,
    rating: value => integer(value) && value >= limits.minRating && value <= limits.maxRating,
    row: value => text(value) && /^[A-F]$/.test(value),
    column: value => text(value) && /^[1-6]$/.test(value),
    lane: value => integer(value) && value <= limits.lanes,
    queue: value => integer(value) && value <= limits.queue,
    width: value => integer(value) && value > 1 && value <= limits.branches,
    branches: value => integer(value) && value <= limits.branches,
};

function check(data, parts, prefix, type, errors)
{
    if (errors.length >= config.errorLimit)
    {
        return;
    }
    if (!parts.length)
    {
        if (!checks[type](data))
        {
            errors.push([prefix.join(separator), words[type]].join(config.join));
        }
        return;
    }
    const [next, ...rest] = parts;
    if (next !== config.wildcard)
    {
        check(data?.[next], rest, [...prefix, next], type, errors);
        return;
    }
    if (!record(data) && !list(data))
    {
        errors.push([prefix.join(separator), words.required].filter(Boolean).join(config.join));
        return;
    }
    for (const [key, entry] of Object.entries(data))
    {
        check(entry, rest, [...prefix, key], type, errors);
    }
}

function formation({ presets, preset, fields })
{
    if (!presets.some(choice => choice.value === preset))
    {
        return words.preset;
    }
    for (const { min, def, max, key, label } of fields)
    {
        if (![min, def, max].every(Number.isFinite) || min > def || def > max)
        {
            return [label, words.bounds].join(config.join);
        }
        if (key === config.columnKey && (min < 1 || max > limits.columns))
        {
            return words.columns;
        }
        if (key === config.rowKey && (min < 1 || max > limits.lanes))
        {
            return words.rows;
        }
    }
}

function clips(groups)
{
    for (const [group, { actions, poses }] of Object.entries(groups))
    {
        for (const [action, frames] of Object.entries(actions))
        {
            if (frames.some(frame => !poses.includes(frame.pose)))
            {
                return [group, action, words.pose].join(config.join);
            }
        }
    }
}

const crossChecks = {
    formation,
    clips,
    status({ rules })
    {
        if (rules.recovery.minimum > rules.recovery.maximum)
        {
            return words.bounds;
        }
        for (const [key, entry] of Object.entries(rules.statuses))
        {
            if (!record(rules.profiles) || !Object.hasOwn(rules.profiles, entry.profile))
            {
                return [key, words.profile].join(config.join);
            }
        }
    },
    stances({ families, selections })
    {
        for (const [key, poses] of Object.entries(selections))
        {
            if (families.some(family => !id(poses[family])))
            {
                return [key, words.stance].join(config.join);
            }
        }
    },
    knowledge({ reads })
    {
        if (reads.minimumClue > reads.maximumClue || reads.minimumExact > reads.maximumExact)
        {
            return words.bounds;
        }
    },
};

/**
 * Validate one tuning table without loading or mutating the running game.
 * @param {string} path Source path from the settings catalog.
 * @param {object} data Parsed draft.
 * @returns {string[]} Problems to fix before saving.
 */
export function BattleProblems(path, data)
{
    const file = path.split(/[\\/]/).at(-1);
    if (!Object.hasOwn(schemas, file) || !/(^|[\\/])tuning[\\/]/.test(path))
    {
        return [];
    }
    if (!record(data))
    {
        return [words.required];
    }
    const { custom, ...groups } = schemas[file];
    const errors = [];
    for (const [type, paths] of Object.entries(groups))
    {
        for (const field of paths)
        {
            check(data, field.split(separator), [], type, errors);
        }
    }
    if (!errors.length && custom)
    {
        const issue = crossChecks[custom](data);
        if (issue)
        {
            errors.push(issue);
        }
    }
    return errors;
}
