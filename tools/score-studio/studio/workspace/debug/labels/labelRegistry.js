// The live registry of labelled UI objects: each is added with a stable key, may be changed or
// removed, and the listeners hear about a burst of changes once. Pure: no DOM, no storage.
import rules from '../../config/labelRules.json' with { type: 'json' };

const { registry } = rules;
const SYNC = (run) => run();

function normalised(spec)
{
    return {
        key: spec.key,
        name: spec.name ?? spec.key,
        kind: spec.kind ?? null,
        source: spec.source ?? null,
        parentKey: spec.parentKey ?? null,
        node: spec.node ?? null,
        alias: spec.alias ?? null,
        aliasParent: spec.aliasParent ?? null,
        about: spec.about ?? null,
        options: spec.options ?? null,
        defaultVisible: spec.defaultVisible ?? true,
    };
}

function differs(before, after)
{
    return Object.keys(after).some((field) => before[field] !== after[field]);
}

/**
 * Makes a registry. schedule(run) decides when listeners are told: the default waits
 * changeDebounceMs, a test passes a function that runs at once.
 */
export function CreateRegistry(schedule = null)
{
    const records = new Map();
    const listeners = new Set();
    let version = 0;
    let timer = null;
    const defer = schedule ?? ((run) =>
    {
        clearTimeout(timer);
        timer = setTimeout(run, registry.changeDebounceMs);
    });

    function notify()
    {
        listeners.forEach((listener) => listener(version));
    }

    function changed()
    {
        version += 1;
        defer(notify);
    }

    function put(spec)
    {
        const next = normalised(spec);
        const before = records.get(next.key);
        records.set(next.key, next);
        return !before || differs(before, next);
    }

    return {
        /** Adds or updates one object by key; returns its record. */
        Register(spec)
        {
            if (put(spec))
            {
                changed();
            }
            return records.get(spec.key);
        },
        /** Removes one object; returns true when it was there. */
        Unregister(key)
        {
            const removed = records.delete(key);
            if (removed)
            {
                changed();
            }
            return removed;
        },
        /** Makes one source's records exactly these specs: adds, updates and removes. */
        Sync(source, specs)
        {
            const keys = new Set(specs.map((spec) => spec.key));
            const stale = [...records.values()]
                .filter((record) => record.source === source && !keys.has(record.key));
            stale.forEach((record) => records.delete(record.key));
            const updated = specs.map((spec) => put({ ...spec, source }));
            if (stale.length > 0 || updated.some(Boolean))
            {
                changed();
            }
        },
        /** Every record, sorted by key so every reader sees the same order. */
        Records()
        {
            return [...records.values()].sort((left, right) => left.key.localeCompare(right.key));
        },
        Get(key)
        {
            return records.get(key);
        },
        /** Runs the listener with the version after each change; returns a function that stops it. */
        OnChange(listener)
        {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        Version()
        {
            return version;
        },
        Clear()
        {
            records.clear();
            changed();
        },
    };
}

export { SYNC as RunNow };
