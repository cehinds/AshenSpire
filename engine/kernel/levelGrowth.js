// The per-level growth switch (engine/kernel/levelGrowth.json): off means no per-level term
// applies to a player or an enemy; the authored numbers are kept and only read as zero.
import config from './levelGrowth.json' with { type: 'json' };

const NO_GROWTH = 0;
const cache = new WeakMap();

function isRecord(value)
{
    return value instanceof Object;
}

/**
 * Whether per-level growth applies. Only an explicit false turns it off.
 * @param {object | undefined} modules The modules settings.
 * @returns {boolean} True when per-level growth applies.
 */
export function PerLevelGrowthOn(modules)
{
    return modules?.[config.module]?.[config.setting] !== false;
}

function zeroed(value)
{
    if (!isRecord(value))
    {
        return value;
    }
    if (Array.isArray(value))
    {
        return value.map(zeroed);
    }
    return Object.fromEntries(
        Object.entries(value).map(([key, entry]) =>
        {
            const isGrowthTerm = config.keys.includes(key) && Number.isFinite(entry);
            return [
                key,
                isGrowthTerm
                    ? NO_GROWTH
                    : zeroed(entry),
            ];
        }),
    );
}

/**
 * A copy of `value` with every per-level term read as zero.
 * @param {*} value The value to copy.
 * @returns {*} The zeroed copy.
 */
export function WithoutLevelGrowth(value)
{
    return zeroed(value);
}

/**
 * `build()` as is while growth is on; else its zeroed copy, kept per modules object.
 * @param {object | undefined} modules The modules settings.
 * @param {Function} build Builds the value.
 * @returns {*} The built value, zeroed when growth is off.
 */
export function GatedByLevelGrowth(modules, build)
{
    if (PerLevelGrowthOn(modules) || !isRecord(modules))
    {
        return build();
    }
    if (!cache.has(modules))
    {
        cache.set(modules, zeroed(build()));
    }
    return cache.get(modules);
}
