// Merges the shared parent mapping when the file changed on disk under a pending save: what the
// user changed since the file was read wins, everything else comes from the file as it is now.

function byKey(entries)
{
    return new Map(entries.map((entry) => [entry.key, entry]));
}

function sameEntry(left, right)
{
    return JSON.stringify(left) === JSON.stringify(right);
}

// Keys changed here (against the base) keep this side's value or absence; the rest follow theirs.
function mergeMaps(base, ours, theirs)
{
    const merged = new Map();
    const names = new Set([...ours.keys(), ...theirs.keys()]);
    names.forEach((name) =>
    {
        const mine = ours.get(name);
        const changedHere = !sameEntry(mine, base.get(name));
        const value = changedHere
            ? mine
            : theirs.get(name);
        if (value !== undefined)
        {
            merged.set(name, value);
        }
    });
    return merged;
}

function mergeParents(base, ours, theirs)
{
    const toMap = (parents) => new Map(Object.entries(parents ?? {}));
    return Object.fromEntries(mergeMaps(toMap(base), toMap(ours), toMap(theirs)));
}

function mergeGroups(base, ours, theirs)
{
    const toMap = (groups) => byKey(groups ?? []);
    return [...mergeMaps(toMap(base), toMap(ours), toMap(theirs)).values()];
}

/** The mapping { parents, groups } from the file's base, this side's and the file's now. */
export function MergeMappings(base, ours, theirs)
{
    return {
        parents: mergeParents(base.parents, ours.parents, theirs.parents),
        groups: mergeGroups(base.groups, ours.groups, theirs.groups),
    };
}
