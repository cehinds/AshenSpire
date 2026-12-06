// Where a record's file sits in the Solution Explorer when the game's containment rules nest it:
// a child record's file goes under its parent's, and a record that holds others gets a folder of
// its own. Pure: the caller passes the rules, the records and how to find a record's id.
const KEY_SEPARATOR = ':';
const NO_PARENT = null;

function keyOf(kind, id)
{
    return `${kind}${KEY_SEPARATOR}${id}`;
}

/**
 * The nesting the rules give the records. rules: the nested, linked containment rules;
 * recordsByKind: kind to its records; idOf(kind, record); childrenOf(rule, parent, records).
 * Returns { parentOf: Map of a record's key to its parent's { kind, id }, holders: Set of the keys
 * of records that hold others }.
 */
export function NestingOf(
    rules,
    recordsByKind,
    idOf,
    childrenOf,
)
{
    const parentOf = new Map();
    const holders = new Set();
    for (const rule of rules)
    {
        for (const parent of recordsByKind[rule.parent] ?? [])
        {
            const children = childrenOf(rule, parent, recordsByKind[rule.child] ?? []);
            const parentId = idOf(rule.parent, parent);
            children.forEach(child =>
            {
                const key = keyOf(rule.child, idOf(rule.child, child));
                if (!parentOf.has(key))
                {
                    parentOf.set(key, { kind: rule.parent, id: parentId });
                }
            });
            if (children.length)
            {
                holders.add(keyOf(rule.parent, parentId));
            }
        }
    }
    return { parentOf, holders };
}

/**
 * The folder path of a record's file: its kind's folder, under its parent's folder when it has
 * one, and inside a folder named for the record when it holds others. folderOf(kind) is the
 * kind's folder; safeName(id) makes an id one path part.
 */
export function FolderPathOf(
    kind,
    id,
    nesting,
    folderOf,
    safeName,
    separator,
)
{
    const key = keyOf(kind, id);
    const parent = nesting.parentOf.get(key) ?? NO_PARENT;
    const base = parent
        ? [
            FolderPathOf(
                parent.kind,
                parent.id,
                nesting,
                folderOf,
                safeName,
                separator,
            ),
            folderOf(kind),
        ].join(separator)
        : folderOf(kind);
    return nesting.holders.has(key)
        ? [base, safeName(id)].join(separator)
        : base;
}

/** True for a record the rules nest under another. */
export function IsNested(kind, id, nesting)
{
    return nesting.parentOf.has(keyOf(kind, id));
}

const NO_BASE = {};

/** The folder's last path part: nested folders name their kind's folder there. */
export function LastSegment(folderKey, separator)
{
    return folderKey.split(separator).at(-1);
}

/**
 * The record a nested kind folder sits under, or null for a top folder. The part before the
 * folder's own is the parent record; the one before that is the parent kind's folder.
 */
export function FolderParent(folderKey, kindOfFolder, separator)
{
    const parts = folderKey.split(separator);
    const [parentFolder, parentRef] = parts.slice(-3, -1);
    const parentKind = parentFolder && kindOfFolder(parentFolder);
    return parentKind
        ? {
            kind: parentKind,
            ref: parentRef,
        }
        : null;
}

/**
 * The fields a new record of childKind starts with when made in a nested folder: the rule
 * between the parent kind and the child says which child field points at the parent, and it is
 * set when that pointer is the parent's id. context: { kindOfFolder(folder), rules,
 * findRecord(kind, ref), idFieldOf(kind), separator }.
 */
export function NewBaseFor(folderKey, childKind, context)
{
    const parent = FolderParent(folderKey, context.kindOfFolder, context.separator);
    const rule = parent && context.rules.find(candidate => candidate.parent === parent.kind
        && candidate.child === childKind
        && candidate.link);
    const record = rule && context.findRecord(parent.kind, parent.ref);
    if (!record || rule.link.parent !== context.idFieldOf(parent.kind))
    {
        return NO_BASE;
    }
    return { [rule.link.child]: record[rule.link.parent] };
}

