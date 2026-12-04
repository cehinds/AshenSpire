// The local deploy manifest as plain data and pure updates: which lists are deployed, in what
// order, with what mode, and the server's manifest built from them. No DOM, no storage.
import manifestConfig from './deployManifest.json' with { type: 'json' };

const {
    entryKeys: Entry,
    kinds: Kinds,
    stateKeys: StateKey,
} = manifestConfig;

function isKnownEntry(entry)
{
    return Boolean(entry?.[Entry.id]) && Boolean(Kinds[entry[Entry.kind]]);
}

function cleanEntry(entry)
{
    return {
        [Entry.id]: String(entry[Entry.id]),
        [Entry.kind]: entry[Entry.kind],
        [Entry.deployMode]: entry[Entry.deployMode] || manifestConfig.defaultDeployMode,
    };
}

/** A deploy with no lists and the default merge strategy. */
export function EmptyDeploy()
{
    return {
        [StateKey.mergeStrategy]: manifestConfig.defaultMergeStrategy,
        [StateKey.lists]: [],
    };
}

/** A stored deploy made safe: known kinds only, no repeated ids. */
export function ParseDeploy(raw)
{
    const seen = new Set();
    const lists = (Array.isArray(raw?.[StateKey.lists]) ? raw[StateKey.lists] : [])
        .filter(isKnownEntry)
        .filter(entry => !seen.has(entry[Entry.id]) && seen.add(entry[Entry.id]))
        .map(cleanEntry);
    return {
        [StateKey.mergeStrategy]: raw?.[StateKey.mergeStrategy]
            || manifestConfig.defaultMergeStrategy,
        [StateKey.lists]: lists,
    };
}

export function IsDeployed(deploy, id)
{
    return deploy[StateKey.lists].some(entry => entry[Entry.id] === id);
}

export function RemoveDeployed(deploy, id)
{
    return {
        ...deploy,
        [StateKey.lists]: deploy[StateKey.lists].filter(entry => entry[Entry.id] !== id),
    };
}

/** Adds the list at the end, or removes it when it is already deployed. */
export function ToggleDeployed(deploy, entry)
{
    if (IsDeployed(deploy, entry[Entry.id]))
    {
        return RemoveDeployed(deploy, entry[Entry.id]);
    }
    return {
        ...deploy,
        [StateKey.lists]: [
            ...deploy[StateKey.lists],
            cleanEntry(entry),
        ],
    };
}

/** Moves the list at `fromIndex` to `toIndex`; an index outside the list changes nothing. */
export function MoveDeployed(deploy, fromIndex, toIndex)
{
    const lists = [...deploy[StateKey.lists]];
    const inRange = index => index >= 0 && index < lists.length;
    if (!inRange(fromIndex) || !inRange(toIndex) || fromIndex === toIndex)
    {
        return deploy;
    }
    const [moved] = lists.splice(fromIndex, 1);
    lists.splice(toIndex, 0, moved);
    return {
        ...deploy,
        [StateKey.lists]: lists,
    };
}

export function SetDeployMode(deploy, id, deployMode)
{
    return {
        ...deploy,
        [StateKey.lists]: deploy[StateKey.lists].map(entry => (
            entry[Entry.id] === id
                ? {
                    ...entry,
                    [Entry.deployMode]: deployMode,
                }
                : entry
        )),
    };
}

export function SetMergeStrategy(deploy, strategy)
{
    return {
        ...deploy,
        [StateKey.mergeStrategy]: strategy,
    };
}

/** The deploy without lists `exists(kind, id)` no longer finds (deleted since). */
export function PruneMissing(deploy, exists)
{
    return {
        ...deploy,
        [StateKey.lists]: deploy[StateKey.lists]
            .filter(entry => exists(entry[Entry.kind], entry[Entry.id])),
    };
}

/**
 * The body POSTed to the server. `resolveList(kind, id)` gives a list as
 * { id, name, assignedClassId, entries }; lists it cannot find are left out.
 */
export function BuildManifest(deploy, resolveList)
{
    const lists = [];
    for (const entry of deploy[StateKey.lists])
    {
        const list = resolveList(entry[Entry.kind], entry[Entry.id]);
        if (list)
        {
            lists.push({
                id: list.id,
                kind: entry[Entry.kind],
                name: list.name,
                assignedClassId: list.assignedClassId || null,
                [Kinds[entry[Entry.kind]].entriesField]: [...(list.deployEntries || list.entries)],
                deployMode: entry[Entry.deployMode],
            });
        }
    }
    return {
        schema: manifestConfig.schema,
        [StateKey.mergeStrategy]: deploy[StateKey.mergeStrategy],
        lists,
    };
}
