// What the user decided about labels: where each one sits (the parent mapping and the groups they
// made, with undo) and which layers are on. Storage is passed in, so tests need no browser.
import rules from '../../config/labelRules.json' with { type: 'json' };

const { keys } = rules;
const TOP_LEVEL = '';
const FIRST_GROUP_NUMBER = 1;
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

function nextGroupKey(groups)
{
    const used = groups
        .map((group) => Number(group.key.slice(keys.groupPrefix.length)))
        .filter(Number.isFinite);
    const next = Math.max(FIRST_GROUP_NUMBER - 1, ...used) + 1;
    return `${keys.groupPrefix}${next}`;
}

/**
 * Makes the state. fileMapping: the saved { parents, groups }; storage: { read(), write(data) }
 * for this browser's own copy ({ mapping, choice } or null).
 */
export function CreateLabelState({ fileMapping, storage })
{
    const stored = storage.read();
    const listeners = new Set();
    const undoStack = [];
    const redoStack = [];
    let mapping = startMapping(fileMapping, stored);
    let choice = { ...(stored?.choice ?? {}) };
    let version = 0;
    let keepMapping = Boolean(stored?.mapping);

    function save()
    {
        storage.write({
            mapping: keepMapping
                ? mapping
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
        to.push(copyMapping(mapping));
        mapping = from.pop();
        tell(keys.mappingChange);
    }

    return {
        Mapping: () => mapping,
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
            const key = nextGroupKey(mapping.groups);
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
            keepMapping = false;
            undoStack.length = 0;
            redoStack.length = 0;
            tell(keys.mappingChange);
        },
        /** After the shared file took the changes: drops this browser's copy of the mapping. */
        ClearStoredMapping()
        {
            keepMapping = false;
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
