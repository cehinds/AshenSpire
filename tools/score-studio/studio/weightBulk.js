// The Weights menu's bulk actions on a list of rows, with no page or state.
// Each entry is { key, groupKey, row }, where row is a Weights row with val, base and set().
import bulkConfig from './weightBulk.json' with { type: 'json' };
import { DefaultOf } from './weightSettings.js';

export const WeightsExportFileName = bulkConfig.exportFileName;

function isPlainObject(value)
{
    return value === Object(value) && !Array.isArray(value);
}

/** Sets each row to its default; gives how many rows were set. */
export function ResetToDefault(entries, settings)
{
    let count = 0;
    for (const entry of entries)
    {
        const value = DefaultOf(
            settings,
            entry.row,
            entry.key,
        );
        if (Number.isFinite(value))
        {
            entry.row.set(value);
            count += 1;
        }
    }
    return count;
}

/** How many of entries Set to 0 leaves alone. */
export function ZeroSkippedCount(entries, skipGroups = bulkConfig.zeroSkipGroups)
{
    return entries.filter((entry) => skipGroups.includes(entry.groupKey)).length;
}

/** Sets each row to 0 but those in a skipped group; gives { changed, skipped }. */
export function SetToZero(entries, skipGroups = bulkConfig.zeroSkipGroups)
{
    const skipped = entries.filter((entry) => skipGroups.includes(entry.groupKey));
    const changed = entries.filter((entry) => !skipped.includes(entry));
    for (const entry of changed)
    {
        entry.row.set(bulkConfig.zeroValue);
    }
    return {
        changed: changed.length,
        skipped: skipped.length,
    };
}

/** The rows' shown values as { weightKey: number }. */
export function ShownValues(entries)
{
    const values = {};
    for (const entry of entries)
    {
        const value = Number(entry.row.val);
        if (Number.isFinite(value))
        {
            values[entry.key] = value;
        }
    }
    return values;
}

/** The Export file: the rows' shown values with the categories, moves and defaults. */
export function WeightsExport(entries, settings)
{
    return {
        kind: bulkConfig.exportKind,
        version: bulkConfig.exportVersion,
        weights: ShownValues(entries),
        categories: settings.categories,
        assignments: settings.assignments,
        defaults: settings.defaults,
    };
}

/** True for a document Import can read: an Export file, or any object with a weights map. */
export function IsWeightsImport(imported)
{
    const kindMatches = !imported?.kind || imported.kind === bulkConfig.exportKind;
    return isPlainObject(imported) && isPlainObject(imported.weights) && kindMatches;
}

/** Sets each imported number on the row with its key; gives { applied, unknown }. */
export function ApplyImportedWeights(entries, weights)
{
    const byKey = new Map(entries.map((entry) => [entry.key, entry]));
    let applied = 0;
    let unknown = 0;
    for (const [key, value] of Object.entries(weights))
    {
        const entry = byKey.get(key);
        if (!entry || !Number.isFinite(value))
        {
            unknown += 1;
            continue;
        }
        entry.row.set(value);
        applied += 1;
    }
    return {
        applied,
        unknown,
    };
}
