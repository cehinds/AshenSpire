// The closed set of places one record can live in a game file, each opened as a slot:
// Exists, Get, Set, Delete, Keys, Ensure, Replace, Remove. The join reader (joinedEntries.js)
// reads and writes every home through a slot, so it never branches on a file's layout.
import config from './joinConfig.json' with { type: 'json' };
import { GetFieldValue, SetFieldValue } from './fieldPaths.js';
import { CsvGroupRows, CsvRecord, InsertCsvRow } from './csvRecords.js';

const SHAPES = config.shapes;
const SCALAR_KEYS = config.scalarKeys;
const NO_ROWS = [];

// A new row starts with the columns it is found by; a dotted column such as `source.id` nests.
function MatchRow(home)
{
    const row = {};
    for (const [column, value] of Object.entries(home.matchFields))
    {
        SetFieldValue(
            row,
            column,
            value,
        );
    }
    return row;
}

function removeFrom(items, item)
{
    const index = items.indexOf(item);
    if (index >= 0)
    {
        items.splice(index, 1);
    }
}

function clearAndAssign(target, value)
{
    for (const key of Object.keys(target))
    {
        delete target[key];
    }
    Object.assign(target, value);
}

// A slot over one live object: reads and writes go straight to it; Ensure makes it when absent.
function objectSlot({
    file,
    find,
    ensure,
    remove,
    rowFor = (block) => block,
})
{
    return {
        file,
        // Makes the record holding `block`; `rowFor` is what a new row needs to be found again.
        Create: (block) =>
        {
            const target = ensure(rowFor(block));
            Object.assign(
                target,
                block,
            );
            return target;
        },
        Exists: () => find() !== undefined,
        Get: (key) => find()?.[key],
        Set: (key, value) =>
        {
            ensure()[key] = value;
        },
        Delete: (key) =>
        {
            const target = find();
            if (target)
            {
                delete target[key];
            }
        },
        Keys: () => Object.keys(find() ?? {}),
        Ensure: ensure,
        Replace: (value) => clearAndAssign(ensure(), value),
        Remove: remove,
    };
}

function containerOf(store, home)
{
    return GetFieldValue(store.Root(home.file), home.at ?? config.defaultAt);
}

function arrayRowSlot({
    store,
    home,
    matches,
    key,
})
{
    const row = () => containerOf(store, home)?.find(matches);
    const valueOf = () => home.valueAt
        ? GetFieldValue(row(), home.valueAt)
        : row();
    const ensure = (initial = MatchRow(home)) =>
    {
        let found = row();
        if (!found)
        {
            found = { ...initial };
            containerOf(store, home).push(found);
        }
        if (home.valueAt && !valueOf())
        {
            SetFieldValue(
                found,
                home.valueAt,
                {},
            );
        }
        store.MarkChanged(home.file);
        return valueOf();
    };
    const remove = () =>
    {
        removeFrom(containerOf(store, home), row());
        store.MarkChanged(home.file);
    };
    return objectSlot({
        file: home.file,
        find: valueOf,
        ensure,
        remove,
        rowFor: (block) => home.valueAt
            ? MatchRow(home)
            : {
                ...MatchRow(home),
                ...block,
            },
    });
}

function csvRowSlot({
    store,
    home,
    matches,
    key,
})
{
    const table = () => store.Root(home.file);
    const cells = () => table().rows.find((candidate) => matches(CsvRecord(table(), candidate)));
    const find = () =>
    {
        const found = cells();
        return found
            ? CsvRecord(table(), found)
            : undefined;
    };
    const ensure = (initial = MatchRow(home)) =>
    {
        if (!cells())
        {
            InsertCsvRow(
                table(),
                initial,
                undefined,
            );
            store.MarkChanged(home.file);
        }
        return find();
    };
    const remove = () =>
    {
        removeFrom(table().rows, cells());
        store.MarkChanged(home.file);
    };
    return objectSlot({
        file: home.file,
        find,
        ensure,
        remove,
        rowFor: (block) => (
            {
                ...MatchRow(home),
                ...block,
            }
        ),
    });
}

function mapEntrySlot({ store, home, key })
{
    const find = () => containerOf(store, home)?.[key];
    const ensure = (initial = {}) =>
    {
        if (!containerOf(store, home))
        {
            SetFieldValue(
                store.Root(home.file),
                home.at,
                {},
            );
        }
        containerOf(store, home)[key] ??= { ...initial };
        store.MarkChanged(home.file);
        return find();
    };
    const remove = () =>
    {
        delete containerOf(store, home)?.[key];
        store.MarkChanged(home.file);
    };
    return objectSlot({
        file: home.file,
        find,
        ensure,
        remove,
    });
}

// A scalar home reads as one named key (`value`, `member`), so a field path can name it.
function scalarSlot({
    home,
    scalarKey,
    alwaysKeyed = false,
    exists,
    read,
    write,
    erase,
    store,
})
{
    const changed = () => store.MarkChanged(home.file);
    return {
        file: home.file,
        Exists: exists,
        Get: (key) => key === scalarKey
            ? read()
            : undefined,
        Set: (key, value) =>
        {
            if (key === scalarKey)
            {
                write(value);
                changed();
            }
        },
        Delete: () =>
        {
            erase();
            changed();
        },
        Keys: () => exists() || alwaysKeyed
            ? [scalarKey]
            : [],
        Ensure: () => undefined,
        Create: (block) =>
        {
            write(block?.[scalarKey]);
            changed();
        },
        Replace: (value) =>
        {
            write(value?.[scalarKey]);
            changed();
        },
        Remove: () =>
        {
            erase();
            changed();
        },
    };
}

function mapValueSlot({ store, home, key })
{
    const container = () => containerOf(store, home);
    return scalarSlot({
        home,
        store,
        scalarKey: SCALAR_KEYS.mapValue,
        exists: () => container() !== undefined && key in container(),
        read: () => container()?.[key],
        write: (value) =>
        {
            if (value === undefined || value === '')
            {
                delete container()?.[key];
                return;
            }
            if (!container())
            {
                SetFieldValue(
                    store.Root(home.file),
                    home.at,
                    {},
                );
            }
            container()[key] = value;
        },
        erase: () => delete container()?.[key],
    });
}

function listMemberSlot({ store, home, key })
{
    const list = () => containerOf(store, home) ?? NO_ROWS;
    return scalarSlot({
        home,
        store,
        scalarKey: SCALAR_KEYS.listMember,
        alwaysKeyed: true,
        exists: () => list().includes(key),
        read: () => list().includes(key),
        write: (member) =>
        {
            if (member && !list().includes(key))
            {
                containerOf(store, home).push(key);
            }
            if (!member)
            {
                removeFrom(list(), key);
            }
        },
        erase: () => removeFrom(list(), key),
    });
}

function folderFilePath(home, key)
{
    const extension = home.extension ?? config.fileExtension;
    return `${home.folder}${config.folderSeparator}${key}${extension}`;
}

// A listed file keeps its own path, so a file named unlike its id is still found.
function folderFileSlot({
    store,
    home,
    key,
    path = folderFilePath(home, key),
})
{
    const find = () => store.files.get(path)?.loaded
        ? store.Root(path)
        : undefined;
    const ensure = (initial = MatchRow(home)) =>
    {
        if (!find())
        {
            store.CreateFile(path, { ...initial });
        }
        return find();
    };
    return {
        ...objectSlot({
            file: path,
            find,
            ensure,
            remove: undefined,
            rowFor: (block) => (
                {
                    ...MatchRow(home),
                    ...block,
                }
            ),
        }),
        Path: path,
    };
}

const SLOT_MAKERS = {
    [SHAPES.arrayRow]: arrayRowSlot,
    [SHAPES.csvRow]: csvRowSlot,
    [SHAPES.mapEntry]: mapEntrySlot,
    [SHAPES.mapValue]: mapValueSlot,
    [SHAPES.listMember]: listMemberSlot,
    [SHAPES.folderFile]: folderFileSlot,
};

/** True when the shape name is one of the closed set. */
export function IsKnownShape(shape)
{
    return Object.hasOwn(
        SLOT_MAKERS,
        shape,
    );
}

/** The slot of one home for one record: `key` is its filled key, `matches` tests a row. */
export function OpenSlot(args)
{
    return SLOT_MAKERS[args.home.shape](args);
}

function fileStem(path, extension)
{
    const name = path.slice(path.lastIndexOf(config.folderSeparator) + 1);
    return name.endsWith(extension)
        ? name.slice(0, -extension.length)
        : name;
}

/** The keys a home holds now, for a new id to be checked against; a folder home is listed. */
export async function HomeKeys(
    store,
    home,
    keyOfRow = (row) => row?.[home.match],
)
{
    if (home.shape === SHAPES.folderFile)
    {
        const extension = home.extension ?? config.fileExtension;
        const paths = await store.FolderFiles(home.folder);
        return paths.map((path) => fileStem(path, extension));
    }
    const container = containerOf(store, home);
    if (home.shape === SHAPES.csvRow)
    {
        const table = store.Root(home.file);
        return table.rows.map((cells) => keyOfRow(CsvRecord(table, cells)));
    }
    if (home.shape === SHAPES.arrayRow)
    {
        return (container ?? NO_ROWS).map(keyOfRow);
    }
    return home.shape === SHAPES.listMember
        ? [...(container ?? NO_ROWS)]
        : Object.keys(container ?? {});
}

/** The records a primary home holds, each { id, fields, matches }; `idOf(fields)` names one. */
export function PrimaryRecords(
    store,
    home,
    idOf,
)
{
    if (home.shape === SHAPES.csvRow)
    {
        const table = store.Root(home.file);
        return CsvGroupRows(table).map((cells) =>
        {
            const fields = CsvRecord(table, cells);
            return {
                id: idOf(fields),
                fields,
            };
        });
    }
    if (home.shape === SHAPES.arrayRow)
    {
        return (containerOf(store, home) ?? NO_ROWS).map((row) => (
            {
                id: idOf(row),
                fields: row,
            }
        ));
    }
    if (home.shape === SHAPES.folderFile)
    {
        return (home.paths ?? NO_ROWS).map((path) => (
            {
                id: idOf(store.Root(path)),
                fields: store.Root(path),
                path,
            }
        ));
    }
    return Object.keys(containerOf(store, home) ?? {}).map((key) => (
        {
            id: key,
            fields: { [home.match]: key },
        }
    ));
}
