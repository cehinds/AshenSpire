// What the user decided about labels: where each one sits (the parent mapping and the groups they
// made, with undo) and which layers are on. Storage is passed in, so tests need no browser.
import rules from '../../config/labelRules.json' with { type: 'json' };

const { keys } = rules;
const TOP_LEVEL = '';
const EMPTY_MAPPING = Object.freeze({
    parents: {},
    groups: [],
});

function copyMapping(mapping)
{
    return {
        parents: { ...mapping.parents },
        groups: mapping.groups.map((group) => ({ ...group })),
    };
}

function startMapping(fileMapping, stored)
{
    const source = stored?.mapping ?? fileMapping ?? EMPTY_MAPPING;
    return copyMapping({
        parents: source.parents ?? {},
        groups: source.groups ?? [],
    });
}

// Time plus random, so two tabs making a group at once never pick the same key.
function newGroupKey()
{
    const when = Date.now().toString(keys.groupKeyRadix);
    const luck = Math.random().toString(keys.groupKeyRadix).slice(keys.groupKeyRandomFrom);
    return `${keys.groupPrefix}${when}${keys.groupKeyJoin}${luck}`;
}

function freshGroupKey(groups, makeKey)
{
    let key = makeKey();
    while (groups.some((group) => group.key === key))
    {
        key = makeKey();
    }
    return key;
}

/**
 * Makes the state. fileMapping: the saved { parents, groups }; storage: { read(), write(data) }
 * for this browser's own copy ({ mapping, base, choice } or null). base is the file's mapping the
 * copy was made from, so a later merge can tell what the copy changed.
 */
export function CreateLabelState({
    fileMapping,
    storage,
    groupKeySource = newGroupKey,
})
{
    const stored = storage.read();
    const listeners = new Set();
    const undoStack = [];
    const redoStack = [];
    let mapping = startMapping(fileMapping, stored);
    let choice = { ...(stored?.choice ?? {}) };
    let version = 0;
    let keepMapping = Boolean(stored?.mapping);
    let keptBase = stored?.base ?? null;
    let mappingRevision = 0;

    function save()
    {
        storage.write({
            mapping: keepMapping
                ? mapping
                : null,
            base: keepMapping
                ? keptBase
                : null,
            choice,
        });
    }

    function tell(what)
    {
        version += 1;
        save();
        listeners.forEach((listener) => listener(what));
    }

    function change(edit)
    {
        keepMapping = true;
        mappingRevision += 1;
        undoStack.push(copyMapping(mapping));
        redoStack.length = 0;
        edit(mapping);
        tell(keys.mappingChange);
    }

    function swap(from, to)
    {
        if (from.length === 0)
        {
            return;
        }
        keepMapping = true;
        mappingRevision += 1;
        to.push(copyMapping(mapping));
        mapping = from.pop();
        tell(keys.mappingChange);
    }

    return {
        Mapping: () => mapping,
        /** True while this browser holds a mapping the shared file has not taken yet. */
        HasKeptMapping: () => keepMapping,
        /** The file mapping the kept copy was made from, or null when that is not known. */
        KeptBase: () => keptBase,
        /** Counts every change of the mapping, so a save can tell if it is still the latest. */
        MappingRevision: () => mappingRevision,
        Choice: () => choice,
        Version: () => version,
        CanUndo: () => undoStack.length > 0,
        CanRedo: () => redoStack.length > 0,
        /** Puts a label under a parent key, at the top level for '', back to default for null. */
        SetParent(key, parentKey)
        {
            change((draft) =>
            {
                if (parentKey === null)
                {
                    delete draft.parents[key];
                    return;
                }
                draft.parents[key] = parentKey;
            });
        },
        /** Makes a group (a folder) and returns its key. */
        AddGroup(name, parentKey = TOP_LEVEL)
        {
            const key = freshGroupKey(mapping.groups, groupKeySource);
            change((draft) =>
            {
                draft.groups.push({
                    key,
                    name,
                });
                draft.parents[key] = parentKey;
            });
            return key;
        },
        RenameGroup(key, name)
        {
            change((draft) =>
            {
                const group = draft.groups.find((candidate) => candidate.key === key);
                if (group)
                {
                    group.name = name;
                }
            });
        },
        /** Deletes a group; what it held goes back to its default parent. */
        RemoveGroup(key)
        {
            change((draft) =>
            {
                draft.groups = draft.groups.filter((group) => group.key !== key);
                delete draft.parents[key];
                Object.keys(draft.parents)
                    .filter((child) => draft.parents[child] === key)
                    .forEach((child) => delete draft.parents[child]);
            });
        },
        /** Takes the shared file's mapping as the only one: this browser's copy is dropped. */
        AdoptMapping(shared)
        {
            mapping = startMapping(shared, null);
            keptBase = copyMapping(mapping);
            mappingRevision += 1;
            keepMapping = false;
            undoStack.length = 0;
            redoStack.length = 0;
            tell(keys.mappingChange);
        },
        /**
         * Takes a mapping merged with a newer file as the current one. This browser keeps its
         * copy until a save succeeds. Undo and redo are cleared: their snapshots
         * predate the merge and would drop the other side's changes.
         */
        MergeMapping(merged, fileMapping)
        {
            keptBase = copyMapping(fileMapping);
            mappingRevision += 1;
            mapping = copyMapping(merged);
            keepMapping = true;
            undoStack.length = 0;
            redoStack.length = 0;
            tell(keys.mappingChange);
        },
        /** After the shared file took the changes: drops this browser's copy of the mapping. */
        ClearStoredMapping(revision, saved)
        {
            keptBase = copyMapping(saved);
            keepMapping = keepMapping && revision !== mappingRevision;
            save();
        },
        Undo: () => swap(undoStack, redoStack),
        Redo: () => swap(redoStack, undoStack),
        /** Replaces the layer choice ({ key: on }). */
        SetChoice(next)
        {
            choice = { ...next };
            tell(keys.choiceChange);
        },
        SetOne(key, on)
        {
            choice = {
                ...choice,
                [key]: on,
            };
            tell(keys.choiceChange);
        },
        /** Runs the listener with what changed (mappingChange or choiceChange); returns its off. */
        Subscribe(listener)
        {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}
