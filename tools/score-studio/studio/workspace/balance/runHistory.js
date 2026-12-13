import table from './balance.json' with { type: 'json' };

const { words, performance: policy } = table;
const text = value => typeof value === typeof '';
const same = (first, second) => JSON.stringify(first) === JSON.stringify(second);

function validMetric(metric)
{
    return text(metric?.name) && Number.isFinite(metric.current)
        && Number.isFinite(metric.proposed);
}

function validInputs(options)
{
    return Object.entries(table.draws).every(([key, limits]) =>
    {
        const value = options?.[key];
        return Number.isSafeInteger(value) && value >= limits.min && value <= limits.max;
    });
}

function valid(record)
{
    const run = record?.run;
    return text(record?.name) && record.name.trim() && Number.isFinite(record.saved)
        && text(record.query) && text(record.group)
        && Array.isArray(record.changes) && record.changes.every(text)
        && Array.isArray(run?.metrics) && run.metrics.every(validMetric)
        && Array.isArray(run.pool) && run.pool.every(text)
        && Number.isFinite(run.elapsed) && Number.isInteger(run.examined)
        && Number.isInteger(run.shifts) && validInputs(run.options);
}

function read(storage)
{
    let records;
    try
    {
        const saved = storage.getItem(policy.storage);
        records = saved === null
            ? []
            : JSON.parse(saved);
    }
    catch
    {
        throw new Error(words.noStorage);
    }
    if (!Array.isArray(records) || !records.every(valid))
    {
        throw new Error(words.missingRun);
    }
    return records;
}

function write(storage, records)
{
    try
    {
        storage.setItem(policy.storage, JSON.stringify(records));
    }
    catch
    {
        throw new Error(words.storage);
    }
}

/**
 * Stores paired trials as data separate from Studio's pending rules and undo history.
 * @param {Storage} storage Browser storage or test adapter.
 * @returns {object} Named records and explicit save and remove commands.
 */
export function RunHistory(storage)
{
    return {
        list: () => read(storage),
        save(name, report)
        {
            const key = name.trim();
            const records = read(storage);
            if (!key || records.some(row => row.name.toLowerCase() === key.toLowerCase()))
            {
                throw new Error(words.unnamed);
            }
            const entry = {
                ...report,
                name: key,
                saved: Date.now(),
            };
            if (!valid(entry))
            {
                throw new Error(words.missingRun);
            }
            write(storage, [entry, ...records]);
            return entry;
        },
        remove(name)
        {
            const remaining = read(storage).filter(entry => entry.name !== name);
            write(storage, remaining);
        },
    };
}

/**
 * Aligns by metric instead of array position, checking pool order and budgets before comparison.
 * @param {object} previous Saved paired run.
 * @param {object} current Active planner result.
 * @returns {object} Whether the scenarios match, and the change from the saved proposal.
 */
export function CompareRuns(previous, current)
{
    const optionsMatch = Object.keys(table.draws).every(key =>
        previous.options[key] === current.options[key]
    );
    const previousRows = new Map(previous.metrics.map(row => [row.name, row]));
    const rows = [];
    for (const metric of current.metrics)
    {
        const prior = previousRows.get(metric.name);
        if (prior)
        {
            rows.push({
                ...prior,
                live: metric.proposed,
                delta: metric.proposed - prior.proposed,
            });
        }
    }
    return {
        comparable: optionsMatch && same(previous.pool, current.pool),
        rows,
    };
}
