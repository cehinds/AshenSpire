import config from './playerSourceSessionConfig.json' with { type: 'json' };
import { ApplyPlayerSourcePlan } from './PlayerSourceSelection.js';

function freezeMetadata(value)
{
    if (value && typeof value === config.objectType && !Object.isFrozen(value))
    {
        for (const nested of Object.values(value))
        {
            freezeMetadata(nested);
        }
        Object.freeze(value);
    }
    return value;
}

function releaseRecords(records)
{
    for (const record of records)
    {
        records.delete(record);
        record.handle.release();
    }
}

function dropBankOwner(bank, owner)
{
    bank.owners.delete(owner);
    if (!bank.owners.size)
    {
        releaseRecords(bank.records);
    }
}

function createBank(metadata, records, originalResources, owner)
{
    const resources = Object.freeze({
        ...originalResources,
        ...Object.fromEntries([...records].map(record => [
            record.descriptor.path,
            record.handle.resource,
        ])),
    });
    return {
        value: Object.freeze({ ...freezeMetadata(metadata), resources }),
        records,
        owners: new Set([owner]),
    };
}

function completePlan(plan, selected)
{
    return {
        sets: selected,
        byOriginalPath: Object.fromEntries(selected.flatMap(set => set.replacements
            .map(replacement => [replacement.originalPath, replacement]))),
        blockedSets: [
            ...plan.blockedSets,
            ...plan.sets.filter(set => !selected.includes(set)).map(set => set.id),
        ],
    };
}

async function loadRaster(descriptor, attempt, group, load, isCurrent)
{
    try
    {
        const handle = await load(descriptor, group.controller.signal);
        if (typeof handle?.release !== config.functionType)
        {
            return null;
        }
        const unavailable = handle.resource === undefined || handle.resource === null;
        if (unavailable || group.failed || !isCurrent(attempt))
        {
            handle.release();
            return null;
        }
        const record = { descriptor, handle };
        attempt.records.add(record);
        group.records.add(record);
        return record;
    }
    catch
    {
        return null;
    }
}

function failSet(group, attempt)
{
    if (group.failed)
    {
        return;
    }
    group.failed = true;
    group.controller.abort();
    for (const record of group.records)
    {
        if (attempt.records.delete(record))
        {
            record.handle.release();
        }
    }
    group.records.clear();
    group.fail(null);
}

function prepareSet(set, attempt, load, isCurrent)
{
    const group = {
        failed: false,
        records: new Set(),
        controller: new AbortController(),
    };
    const abort = () => group.controller.abort();
    attempt.controller.signal.addEventListener(config.abortEvent, abort, { once: true });
    if (attempt.controller.signal.aborted)
    {
        abort();
    }
    const failure = new Promise(resolve =>
    {
        group.fail = resolve;
    });
    const descriptors = set.replacements.flatMap(replacement => config.variants.map(variant =>
        freezeMetadata({
            ...replacement.raster[variant],
            canonicalPath: replacement.path,
            variant,
        })));
    const requests = descriptors.map(async descriptor =>
    {
        const record = await loadRaster(descriptor, attempt, group, load, isCurrent);
        if (!record)
        {
            failSet(group, attempt);
        }
        return record;
    });
    const complete = Promise.all(requests).then(records => records.every(Boolean) ? set : null);
    return Promise.race([failure, complete]).finally(() =>
    {
        attempt.controller.signal.removeEventListener(config.abortEvent, abort);
        group.records.clear();
    });
}

/**
 * Prepares atomic default sources without changing live rendering or acquiring on queries.
 * Original rasters stay borrowed until disposal and the release of every session lease.
 * Each load transfers an owned opaque resource and its release callback.
 * @param {object} options Original metadata, borrowed rasters, loader and commit callback.
 * @returns {object} Current context, explicit refresh/lease/settle operations and disposal.
 */
export function CreatePlayerSourceSession({
    originalContext,
    originalResources = {},
    load,
    onCommit = () => {},
})
{
    const originals = freezeMetadata(structuredClone(originalContext));
    const borrowed = Object.freeze({ ...originalResources });
    const currentOwner = {};
    const pendingOwner = {};
    const leases = new Map();
    const attempts = new Set();
    const originalPlan = { sets: [], byOriginalPath: {}, blockedSets: [] };
    let generation = config.initialGeneration;
    let disposed = false;
    let pending = null;
    let current = createBank({
        ...originals,
        plan: originalPlan,
    }, new Set(), borrowed, currentOwner);

    function isCurrent(attempt)
    {
        return !disposed && generation === attempt.generation;
    }

    function invalidate()
    {
        generation += config.generationStep;
        if (pending)
        {
            dropBankOwner(pending, pendingOwner);
            pending = null;
        }
        for (const attempt of attempts)
        {
            attempt.controller.abort();
            releaseRecords(attempt.records);
        }
        attempts.clear();
    }

    async function refresh({ plan, revision })
    {
        if (disposed)
        {
            return false;
        }
        invalidate();
        const captured = structuredClone({ plan, revision });
        const applicable = ApplyPlayerSourcePlan({ ...originals, plan: captured.plan }).plan;
        freezeMetadata(applicable);
        const attempt = {
            generation,
            records: new Set(),
            controller: new AbortController(),
        };
        attempts.add(attempt);
        const selected = await Promise.all(applicable.sets.map(set =>
            prepareSet(set, attempt, load, isCurrent)));
        attempts.delete(attempt);
        if (!isCurrent(attempt))
        {
            releaseRecords(attempt.records);
            return false;
        }
        const preparedPlan = completePlan(applicable, selected.filter(Boolean));
        const projected = ApplyPlayerSourcePlan({ ...originals, plan: preparedPlan });
        pending = createBank({
            ...originals,
            ...projected,
            revision: captured.revision,
            generation: attempt.generation,
        }, attempt.records, borrowed, pendingOwner);
        return true;
    }

    function acquire(owner)
    {
        if (disposed)
        {
            return null;
        }
        const lease = Object.freeze({ owner, context: current.value });
        leases.set(lease, current);
        current.owners.add(lease);
        return lease;
    }

    function release(lease)
    {
        const bank = leases.get(lease);
        if (!bank)
        {
            return false;
        }
        leases.delete(lease);
        dropBankOwner(bank, lease);
        return true;
    }

    function settle()
    {
        if (disposed || leases.size || !pending)
        {
            return false;
        }
        const previous = current;
        current = pending;
        pending = null;
        current.owners.add(currentOwner);
        dropBankOwner(current, pendingOwner);
        dropBankOwner(previous, currentOwner);
        onCommit(current.value);
        return true;
    }

    function dispose()
    {
        if (disposed)
        {
            return;
        }
        disposed = true;
        invalidate();
        dropBankOwner(current, currentOwner);
    }

    return Object.freeze({
        get current()
        {
            return current.value;
        },
        refresh,
        acquire,
        release,
        settle,
        dispose,
    });
}
