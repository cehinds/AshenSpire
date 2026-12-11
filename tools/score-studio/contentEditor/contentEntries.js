// Turns one configured section into the entries the list shows, each reading its file lazily.
import names from './domNames.json' with { type: 'json' };
import { GetFieldValue, SetFieldValue } from './fieldPaths.js';
import { IsCsvPath } from './fileCodecs.js';
import { JoinedEntries } from './joinedEntries.js';
import { HiddenEntryKeys } from '../studio/features/offFeatureFilter.js';
import {
    CsvGroupRows,
    CsvRecord,
    WriteCsvRow,
} from './csvRecords.js';

const FOLDER_SEPARATOR = '/';
const NO_PREFIX = '';
const WHOLE_FILE = '';
const NO_GROUP = {};
const PATH_SEPARATOR = names.dotSeparator;

// The top-level key of the file a dotted path starts in, as the Code view selects it.
function topKeys(path)
{
    const top = String(path ?? '').split(PATH_SEPARATOR)[0];
    return top
        ? [top]
        : [];
}

function fieldsFor(section, group, fieldSets)
{
    const setName = group.fieldSet || section.fieldSet;
    return setName
        ? fieldSets[setName]
        : section.fields;
}

// `fieldSetBy` adds the field set an item names, such as a test suite's checker criteria:
// `{ key, prefix, fallback }` picks fieldSets[prefix + item[key]], else fieldSets[fallback].
function itemFields(
    group,
    fieldSets,
    item,
    baseFields,
)
{
    const pick = group.fieldSetBy;
    if (!pick)
    {
        return baseFields;
    }
    const named = fieldSets[`${pick.prefix ?? NO_PREFIX}${item?.[pick.key]}`];
    const extra = named ?? fieldSets[pick.fallback] ?? [];
    return [
        ...baseFields,
        ...extra,
    ];
}

// Keys a group lists in `skipKeys` or an off feature hides are not entries.
function entryKeys(section, group, container)
{
    if (Array.isArray(container))
    {
        return container.map((item, index) => index);
    }
    const skipped = new Set([
        ...(group.skipKeys || []),
        ...HiddenEntryKeys(section.id, group.each, container),
    ]);
    return Object.keys(container).filter((key) => !skipped.has(key));
}

function pathAccess(store, file, path)
{
    return {
        read: () => GetFieldValue(store.Root(file), path),
        write: (value) =>
        {
            if (!path)
            {
                store.SetRoot(file, value);
                return;
            }
            SetFieldValue(store.Root(file), path, value);
            store.MarkChanged(file);
        },
    };
}

// A key may hold dots, as a file path does, so an item is reached through its container.
function itemAccess(store, file, each, key)
{
    const container = () => GetFieldValue(store.Root(file), each);
    return {
        read: () => container()?.[key],
        write: (value) =>
        {
            container()[key] = value;
            store.MarkChanged(file);
        },
    };
}

/** One entry: how to name it, read it and write it back through the store. */
// `idOf(value)` gives the game id other content names the entry by; entries without one have none.
function makeEntry({
    key,
    file,
    store,
    access,
    fields,
    labelOf,
    lockedKeys,
    remove,
    idOf,
    jsonKeys = [],
})
{
    const entry = {
        hasId: Boolean(idOf),
        UsageId: () => idOf?.(entry.Read()),
        Remove: remove,
        key,
        file,
        jsonKeys,
        fields,
        lockedKeys: lockedKeys || [],
        Read: access.read,
        Write: access.write,
        View: () => entry.Read(),
        FileRoot: () => store.Root(file),
        Label: () => labelOf(entry.View()),
    };
    return entry;
}

// A list item is found again by identity, since positions shift after an earlier removal.
function removeItem(
    container,
    key,
    item,
)
{
    if (Array.isArray(container))
    {
        const index = container.indexOf(item);
        if (index >= 0)
        {
            container.splice(index, 1);
        }
        return;
    }
    if (container[key] === item)
    {
        delete container[key];
    }
}

// Entries of a tool-kept list, such as the test registry, are not game ids: game files never
// name them, so they offer neither Where used nor Delete.
function fixedEntry(entry)
{
    entry.hasId = false;
    entry.Remove = null;
    return entry;
}

// A CSV row is one entry, read and written as a record keyed by the header; `whereIn` keeps
// only the rows a group lists, such as the schools of the tag tree.
function csvEntries(section, group, base)
{
    const table = base.store.Root(base.file);
    return CsvGroupRows(table, group.whereIn).map((cells) =>
    {
        const record = CsvRecord(table, cells);
        const itemKey = record[section.keyField];
        const entry = makeEntry({
            ...base,
            key: `${group.keyPrefix ?? NO_PREFIX}${itemKey}`,
            access: {
                read: () => record,
                write: (value) =>
                {
                    WriteCsvRow(
                        table,
                        cells,
                        value,
                    );
                    base.store.MarkChanged(base.file);
                },
            },
            labelOf: (value) => value?.[section.labelField] || itemKey,
            remove: () =>
            {
                removeItem(
                    table.rows,
                    null,
                    cells,
                );
                base.store.MarkChanged(base.file);
            },
            idOf: () => itemKey,
        });
        return section.fixedEntries
            ? fixedEntry(entry)
            : entry;
    });
}

function eachEntries(section, group, base)
{
    if (IsCsvPath(base.file))
    {
        return csvEntries(section, group, base);
    }
    const container = GetFieldValue(base.store.Root(base.file), group.each) || {};
    return entryKeys(section, group, container).map((key) =>
    {
        const item = container[key];
        const itemKey = Array.isArray(container)
            ? item?.[section.keyField] ?? String(key)
            : key;
        const entryKey = `${group.keyPrefix ?? NO_PREFIX}${itemKey}`;
        const labelOf = (value) => value?.[section.labelField] ?? entryKey;
        const remove = () =>
        {
            removeItem(
                container,
                key,
                item,
            );
            base.store.MarkChanged(base.file);
        };
        const entry = makeEntry({
            ...base,
            fields: itemFields(
                group,
                base.fieldSets,
                item,
                base.fields,
            ),
            key: entryKey,
            access: itemAccess(
                base.store,
                base.file,
                group.each,
                key,
            ),
            labelOf,
            remove,
            idOf: () => itemKey,
            jsonKeys: topKeys(group.each),
        });
        return section.fixedEntries
            ? fixedEntry(entry)
            : entry;
    });
}

async function fileEntries(section, fieldSets, store)
{
    await store.Load(section.file);
    const entries = [];
    for (const group of section.entries)
    {
        const base = {
            file: section.file,
            store,
            fields: fieldsFor(section, group, fieldSets),
            fieldSets,
            lockedKeys: section.lockedKeys,
        };
        if (group.each !== undefined)
        {
            entries.push(...eachEntries(section, group, base));
            continue;
        }
        const labelOf = () => group.label;
        entries.push(makeEntry({
            ...base,
            key: group.path || group.label,
            access: pathAccess(
                store,
                section.file,
                group.path,
            ),
            labelOf,
            jsonKeys: topKeys(group.path),
        }));
    }
    return entries;
}

function folderEntry(
    section,
    fieldSets,
    store,
    { file, fallback },
)
{
    const entry = makeEntry({
        key: fallback,
        file,
        store,
        access: pathAccess(
            store,
            file,
            WHOLE_FILE,
        ),
        fields: fieldsFor(
            section,
            NO_GROUP,
            fieldSets,
        ),
        lockedKeys: section.lockedKeys,
        labelOf: (value) => value?.[section.labelField] ?? fallback,
        idOf: (value) => value?.[section.keyField] ?? fallback,
    });
    return section.fixedEntries
        ? fixedEntry(entry)
        : entry;
}

// A folder section with `fixedEntries`, such as Studio words, lists files that are not game ids.
async function folderEntries(section, fieldSets, store)
{
    const files = await store.FolderFiles(section.folder, section.filter);
    await Promise.all(files.map((file) => store.Load(file)));
    return files.map((file) =>
        folderEntry(
            section,
            fieldSets,
            store,
            {
                file,
                fallback: file.slice(section.folder.length + FOLDER_SEPARATOR.length),
            },
        )
    );
}

// Every entry of a section, in file or folder order.
export async function LoadEntries(section, fieldSets, store)
{
    if (section.join)
    {
        return JoinedEntries(section, fieldSets, store);
    }
    return section.folder
        ? folderEntries(section, fieldSets, store)
        : fileEntries(section, fieldSets, store);
}
