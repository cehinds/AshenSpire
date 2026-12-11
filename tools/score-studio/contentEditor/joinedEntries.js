// A section whose record lives in several game files at once: a `join` block names each file
// (a home) and how the record sits in it. The entry reads as { homeId: record }, so a field path
// such as `piece.range` reaches one home, and one edit marks every file it touched.
import config from './joinConfig.json' with { type: 'json' };
import { FillTemplate } from '../../../engine/foundation/textTemplate.js';
import { GetFieldValue } from './fieldPaths.js';
import {
    IsKnownShape,
    OpenSlot,
    PrimaryRecords,
} from './joinShapes.js';

const ID_TOKEN = config.idToken;
const SHAPES = config.shapes;
const NO_FIELDS = [];
const OBJECT_TYPE = config.types.object;
const SYMBOL_TYPE = config.types.symbol;
const PROBLEM_KEYS = config.problemKeys;

function problem(key, tokens)
{
    return new Error(FillTemplate(config.problems[key], tokens));
}

/** Throws a plain error naming the first thing wrong with a section's join block. */
export function CheckJoin(section)
{
    const { homes, primary } = section.join;
    if (!homes?.[primary])
    {
        throw problem(
            PROBLEM_KEYS.unknownPrimary,
            {
                section: section.id,
                home: primary,
            },
        );
    }
    for (const [home, definition] of Object.entries(homes))
    {
        if (!IsKnownShape(definition.shape))
        {
            throw problem(
                PROBLEM_KEYS.unknownShape,
                {
                    home,
                    shape: definition.shape,
                },
            );
        }
    }
}

// A field that names `mirror` paths writes the same value there, so duplicated columns agree.
function joinFields(fields)
{
    return (fields ?? NO_FIELDS).map((field) => field.mirror
        ? {
            ...field,
            alsoWrites: [
                ...(field.alsoWrites ?? NO_FIELDS),
                ...field.mirror,
            ],
        }
        : field
    );
}

function homeView(slot)
{
    const keyed = (key) => typeof key !== SYMBOL_TYPE && slot.Keys().includes(key);
    return new Proxy(
        {},
        {
            get: (target, key) => typeof key === SYMBOL_TYPE
                ? undefined
                : slot.Get(key),
            set: (target, key, value) =>
            {
                slot.Set(
                    key,
                    value,
                );
                return true;
            },
            deleteProperty: (target, key) =>
            {
                slot.Delete(key);
                return true;
            },
            has: (target, key) => keyed(key),
            ownKeys: () => slot.Keys(),
            getOwnPropertyDescriptor: (target, key) => keyed(key)
                ? {
                    value: slot.Get(key),
                    writable: true,
                    enumerable: true,
                    configurable: true,
                }
                : undefined,
        },
    );
}

// The record as { homeId: view }; a home with nothing stored yet is left out of its key list.
function composedView(slots)
{
    const present = () => Object.keys(slots).filter((home) => slots[home].Exists());
    const isHome = (key) => Object.hasOwn(
        slots,
        key,
    );
    return new Proxy(
        {},
        {
            get: (target, key) => isHome(key)
                ? homeView(slots[key])
                : undefined,
            set: (target, key, value) =>
            {
                if (isHome(key))
                {
                    slots[key].Replace(value);
                }
                return true;
            },
            has: (target, key) => isHome(key),
            ownKeys: present,
            getOwnPropertyDescriptor: (target, key) => isHome(key) && slots[key].Exists()
                ? {
                    value: homeView(slots[key]),
                    writable: true,
                    enumerable: true,
                    configurable: true,
                }
                : undefined,
        },
    );
}

/**
 * The columns a home's row is found by. A text `match` is one column holding the home's key; an
 * object `match` lists several columns, each a template over the record's fields.
 */
export function MatchFields(
    match,
    key,
    context,
)
{
    if (typeof match === OBJECT_TYPE)
    {
        return Object.fromEntries(Object.entries(match).map(([column, template]) => [
            column,
            FillTemplate(
                template,
                context,
            ),
        ]));
    }
    return { [match]: key };
}

/** True when the row holds every column of the match fields. */
export function RowMatches(row, matchFields)
{
    return Object.entries(matchFields).every(([column, value]) => GetFieldValue(
        row,
        column,
    ) === value);
}

/** One slot per home of a record { id, fields, matches, path }, each carrying its filled Key. */
export function SlotsFor(
    join,
    store,
    record,
)
{
    const context = {
        ...record.fields,
        [ID_TOKEN]: record.id,
    };
    const slots = {};
    for (const [homeId, home] of Object.entries(join.homes))
    {
        const match = home.match ?? config.defaultMatch;
        const key = FillTemplate(
            home.key ?? config.defaultKeyTemplate,
            context,
        );
        const isPrimary = homeId === join.primary;
        const matchFields = MatchFields(
            match,
            key,
            context,
        );
        const opened = {
            ...home,
            match,
            matchFields,
        };
        slots[homeId] = {
            ...OpenSlot({
                store,
                key,
                home: opened,
                matches: isPrimary
                    ? (row) => record.matches(row)
                    : (row) => RowMatches(
                        row,
                        matchFields,
                    ),
                path: isPrimary
                    ? record.path
                    : undefined,
            }),
            Key: key,
            Home: opened,
        };
    }
    return slots;
}

function joinedEntry(
    section,
    store,
    record,
    fields,
)
{
    const slots = SlotsFor(
        section.join,
        store,
        record,
    );
    const view = composedView(slots);
    const slotList = Object.values(slots);
    // A folder home with no file yet has nothing open to mark.
    const files = () => [...new Set(slotList.map((slot) => slot.file))]
        .filter((file) => store.files.get(file)?.loaded);
    return {
        hasId: true,
        key: record.id,
        file: slots[section.join.primary].file,
        jsonKeys: NO_FIELDS,
        fields,
        lockedKeys: section.lockedKeys || NO_FIELDS,
        slots,
        UsageId: () => record.id,
        Read: () => view,
        View: () => view,
        FileRoot: () => store.Root(slots[section.join.primary].file),
        Label: () => GetFieldValue(
            view,
            section.labelField,
        ) ?? record.id,
        Write: (value) =>
        {
            for (const [homeId, homeValue] of Object.entries(value ?? {}))
            {
                slots[homeId]?.Replace(homeValue);
            }
            files().forEach((file) => store.MarkChanged(file));
        },
        Remove: () =>
        {
            slotList
                .filter((slot) => slot.Exists() && slot.Remove)
                .forEach((slot) => slot.Remove());
        },
        ChangedFiles: files,
        // The homes a record should have but has no data in yet; an optional home never counts.
        MissingHomes: () => Object.entries(section.join.homes)
            .filter(([homeId, home]) => !home.optional && !slots[homeId].Exists())
            .map(([homeId]) => homeId),
    };
}


function isFolderHome(home)
{
    return home.shape === SHAPES.folderFile;
}

// Row, map and list homes are one file each; a folder home lists its files, the primary's in full.
async function loadHomes(join, store)
{
    const files = Object.values(join.homes)
        .filter((home) => !isFolderHome(home))
        .map((home) => home.file);
    await Promise.all([...new Set(files)].map((file) => store.Load(file)));
    const listed = {};
    for (const [homeId, home] of Object.entries(join.homes))
    {
        if (isFolderHome(home))
        {
            listed[homeId] = new Set(await store.FolderFiles(
                home.folder,
                home.filter,
            ));
        }
    }
    const primary = join.homes[join.primary];
    if (isFolderHome(primary))
    {
        await Promise.all([...listed[join.primary]].map((path) => store.Load(path)));
    }
    return listed;
}

// A secondary folder home's file is read only for the records that have one.
async function loadFolderFiles(
    entries,
    join,
    listed,
    store,
)
{
    const paths = entries.flatMap((entry) => Object.entries(entry.slots)
        .filter(([homeId, slot]) => homeId !== join.primary && slot.Path)
        .filter(([homeId, slot]) => listed[homeId].has(slot.Path))
        .map(([, slot]) => slot.Path)
    );
    await Promise.all(paths.map((path) => store.Load(path)));
}

function primaryRecords(
    join,
    store,
    listed,
)
{
    const primary = join.homes[join.primary];
    const idTemplate = join.key ?? join.idTemplate ?? config.defaultIdTemplate;
    const idOf = (row) => FillTemplate(
        idTemplate,
        row,
    );
    const records = PrimaryRecords(
        store,
        {
            ...primary,
            match: primary.match ?? config.defaultMatch,
            paths: [...(listed[join.primary] ?? NO_FIELDS)],
        },
        idOf,
    );
    return records.map((record) => (
        {
            ...record,
            matches: (row) => idOf(row) === record.id,
        }
    ));
}

/** Every record of a joined section as an entry, in the primary home's order. */
export async function JoinedEntries(section, fieldSets, store)
{
    CheckJoin(section);
    const { join } = section;
    const listed = await loadHomes(
        join,
        store,
    );
    const fields = joinFields(section.fields);
    const entries = primaryRecords(
        join,
        store,
        listed,
    ).map((record) => joinedEntry(
        section,
        store,
        record,
        fields,
    ));
    await loadFolderFiles(
        entries,
        join,
        listed,
        store,
    );
    return entries;
}
