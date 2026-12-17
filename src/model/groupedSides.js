// A grouped value: one `all` that every side inherits, and per-side overrides. A blank side
// takes `all`. An older save stored a mode (all, axis, sides) and its own keys; it migrates.
const NOTHING = '';

function isBlank(value)
{
    return value === NOTHING || value === null || value === undefined;
}

function collapsed(sides, sideKeys)
{
    const first = sides[sideKeys[0]];
    const same = sideKeys.every((side) => sides[side] === first);
    if (!same || isBlank(first))
    {
        return {
            all: NOTHING,
            sides,
        };
    }

    return {
        all: first,
        sides: Object.fromEntries(sideKeys.map((side) => [side, NOTHING])),
    };
}

/**
 * Read a stored grouped value in the one current shape.
 * @param {object} stored The saved value, current or older (with a mode key).
 * @param {object} keys { sides, allKey, modeKey, modeKeys }: the side names, the key every side
 *   inherits, the older mode key, and for each older mode the key each side read.
 * @returns {object} The value with its mode removed and the sides filled in.
 */
export function NormalizeGrouped(stored, keys)
{
    const { sides: sideKeys, allKey, modeKey, modeKeys } = keys;
    const source = stored ?? {};
    const mode = source[modeKey];
    if (isBlank(mode) || !modeKeys?.[mode])
    {
        const { [modeKey]: dropped, ...current } = source;

        return {
            ...current,
            [allKey]: current[allKey] ?? NOTHING,
            ...Object.fromEntries(sideKeys.map((side) => [side, current[side] ?? NOTHING])),
        };
    }
    const { [modeKey]: dropped, ...rest } = source;
    const read = Object.fromEntries(sideKeys.map((side) =>
    {
        return [side, rest[modeKeys[mode][side]] ?? NOTHING];
    }));
    const { all, sides } = collapsed(read, sideKeys);
    const written = Object.fromEntries(Object.entries(rest).filter(([key]) =>
    {
        return !Object.values(modeKeys).some((map) => Object.values(map).includes(key));
    }));

    return {
        ...written,
        [allKey]: all,
        ...sides,
    };
}

/** The value each side ends up with: its own, else all, else blank. */
export function EffectiveSides(grouped, keys)
{
    return Object.fromEntries(keys.sides.map((side) =>
    {
        const own = grouped[side];

        return [side, isBlank(own) ? (grouped[keys.allKey] ?? NOTHING) : own];
    }));
}

/** What a group header shows: the shared value, or blank and mixed when the sides differ. */
export function HeaderOf(grouped, keys)
{
    const values = Object.values(EffectiveSides(grouped, keys));
    const mixed = values.some((value) => value !== values[0]);

    return {
        value: mixed ? NOTHING : values[0],
        mixed,
    };
}

/** True when a side holds its own value that differs from what it would inherit. */
export function HasOverrides(grouped, keys)
{
    const all = grouped[keys.allKey] ?? NOTHING;

    return keys.sides.some((side) => !isBlank(grouped[side]) && grouped[side] !== all);
}

/** Typing in the header: every side takes the value and the overrides are cleared. */
export function SetAllSides(grouped, keys, value)
{
    return {
        ...grouped,
        [keys.allKey]: value,
        ...Object.fromEntries(keys.sides.map((side) => [side, NOTHING])),
    };
}

/** Typing in one side: only that side changes and it becomes an override. */
export function SetOneSide(grouped, side, value)
{
    return {
        ...grouped,
        [side]: value,
    };
}
