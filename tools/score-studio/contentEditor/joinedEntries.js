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
            'unknownPrimary',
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
                'unknownShape',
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
    const keyed = (key) => typeof key !== 'symbol' && slot.Keys().includes(key);
    return new Proxy(
        {},
        {
            get: (target, key) => typeof key === 'symbol'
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

function slotsFor(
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
        slots[homeId] = OpenSlot({
            store,
            key,
            home: {
                ...home,
                match,
            },
            matches: isPrimary
                ? (row) => record.matches(row)
                : (row) => row?.[match] === key,
        });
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
    const slots = slotsFor(
        section.join,
        store,
        record,
    );
    const view = composedView(slots);
    const slotList = Object.values(slots);
    const files = () => slotList.map((slot) => slot.file);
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
    };
}

async function loadHomeFiles(join, store)
{
    const files = Object.values(join.homes)
        .filter((home) => home.shape !== SHAPES.folderFile)
        .map((home) => home.file);
    await Promise.all([...new Set(files)].map((file) => store.Load(file)));
}

/** Every record of a joined section as an entry, in the primary home's order. */
export async function JoinedEntries(section, fieldSets, store)
{
    CheckJoin(section);
    const { join } = section;
    await loadHomeFiles(
        join,
        store,
    );
    const primary = join.homes[join.primary];
    const idTemplate = join.idTemplate ?? config.defaultIdTemplate;
    const fields = joinFields(section.fields);
    const records = PrimaryRecords(
        store,
        {
            ...primary,
            match: primary.match ?? config.defaultMatch,
        },
        (row) => FillTemplate(
            idTemplate,
            row,
        ),
    );
    return records.map((record) => joinedEntry(
        section,
        store,
        {
            ...record,
            matches: (row) => FillTemplate(
                idTemplate,
                row,
            ) === record.id,
        },
        fields,
    ));
}
