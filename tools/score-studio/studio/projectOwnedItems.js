// The equipment a project's own game content holds (weapons.csv, outfits.csv and their gear rows)
// that the built-in roster does not list, as the Items gallery's entries. A project that dropped
// every built-in item would otherwise show an empty gallery with its own gear missing.
import config from './projectOwnedItems.json' with { type: 'json' };
import { contentBundle } from '../engineAdapter.js';
import { ParseCsvTable } from '../contentEditor/csvText.js';
import { buildItemRoster } from '../itemStudio.js';
import { ContentPaths } from './projectContentPaths.js';

const {
    gearFields,
    typeFields,
    packageFields,
    tagFamilies,
} = config;
const NO_ROWS = [];
const NO_ENTRIES = [];
const NO_TYPES = {};
const cache = {
    key: null,
    entries: NO_ENTRIES,
};

function parseJson(text, fallback)
{
    if (typeof text !== config.textType)
    {
        return fallback;
    }
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return fallback;
    }
}

function recordsOf(text)
{
    if (typeof text !== config.textType)
    {
        return NO_ROWS;
    }
    const { columns, rows } = ParseCsvTable(text);
    return rows.map((cells) => Object.fromEntries(columns.map((column, at) =>
    {
        return [column, cells[at] ?? config.emptyText];
    })));
}

function withNumbers(record, columns)
{
    const numbers = columns
        .filter((column) => record[column] !== undefined && record[column] !== config.emptyText)
        .map((column) => [column, Number(record[column])]);
    return {
        ...record,
        ...Object.fromEntries(numbers),
    };
}

function listOf(text)
{
    return text
        ? text.split(config.listDelimiter)
        : config.emptyList;
}

function gearRowFor(gearRows, file, id)
{
    return gearRows.find((row) =>
    {
        const source = row[gearFields.source];
        return source?.file === file && source?.[gearFields.sourceId] === id;
    });
}

function gearCopy(gearRow)
{
    return Object.fromEntries([gearFields.triggers, gearFields.modifiers]
        .filter((field) => gearRow?.[field] !== undefined)
        .map((field) => [field, structuredClone(gearRow[field])]));
}

function weaponPiece(record, context)
{
    const own = withNumbers(record, config.weaponNumberColumns);
    const packageRow = context.packages.find((row) => row[packageFields.weaponId] === record.id);
    const gearType = context.types[typeFields.weaponItems]?.[record.id];
    return {
        ...own,
        mods: listOf(record.mods),
        ...(packageRow
            ? { [packageFields.target]: packageRow[packageFields.package] }
            : {}),
        ...(gearType
            ? { [config.weaponGearField]: gearType }
            : {}),
        ...gearCopy(gearRowFor(context.gear, context.paths.weapons, record.id)),
    };
}

function armourPiece(record, context)
{
    const own = withNumbers(record, config.armourNumberColumns);
    const gearGroup = context.types[typeFields.armourItems]?.[record.id];
    return {
        ...own,
        kind: config.armourKind,
        mods: listOf(record.mods),
        ...(gearGroup
            ? { [config.armourGearField]: gearGroup }
            : {}),
        ...gearCopy(gearRowFor(context.gear, context.paths.armour, record.id)),
    };
}

function ownedPieces(content)
{
    const paths = ContentPaths(content, config.files);
    const context = {
        paths,
        gear: parseJson(content[paths.gear], NO_ROWS),
        packages: parseJson(content[paths.packages], NO_ROWS),
        types: parseJson(content[paths.types], NO_TYPES),
    };
    const weapons = recordsOf(content[paths.weapons])
        .filter((record) => record.id)
        .map((record) => weaponPiece(record, context));
    const armour = recordsOf(content[paths.armour])
        .filter((record) => record.id)
        .map((record) => armourPiece(record, context));
    return {
        weapons,
        armour,
        gear: context.gear,
        paths,
    };
}

function tagRows(pieces)
{
    const fromGear = (piece, family, scope, file) =>
    {
        const row = gearRowFor(pieces.gear, file, piece.id);
        return [...new Set(row?.[gearFields.tags] ?? NO_ROWS)].map((tagId) =>
        {
            return {
                family,
                scope,
                objectId: piece.id,
                tagId,
            };
        });
    };
    return [
        ...pieces.weapons.flatMap((piece) =>
        {
            return fromGear(piece, tagFamilies.weapon, config.emptyText, pieces.paths.weapons);
        }),
        ...pieces.armour.flatMap((piece) =>
        {
            return fromGear(piece, tagFamilies.armour, piece.classId, pieces.paths.armour);
        }),
    ];
}

function ownedEntries(content)
{
    const pieces = ownedPieces(content);
    const bundle = {
        ...contentBundle,
        tagging: tagRows(pieces),
        relics: NO_ROWS,
        equipment: {
            ...contentBundle.equipment,
            armaments: pieces.weapons,
            armour: pieces.armour,
        },
    };
    return buildItemRoster(bundle).items.map((entry) =>
    {
        return {
            ...entry,
            [config.ownedFlag]: true,
        };
    });
}

function carryField(owned, item, field)
{
    if (!owned || !item.raw)
    {
        return;
    }
    const value = owned.raw?.[field];
    if (value === undefined)
    {
        delete item.raw[field];
        delete item[field];
        return;
    }
    item.raw[field] = structuredClone(value);
    item[field] = structuredClone(value);
}

function sameItem(entry, item)
{
    return entry.kind === item.kind && entry.raw?.id === item.raw?.id;
}

/** The entries the list does not already hold, the same kind and id counting as held. */
export function WithoutListed(entries, items)
{
    return entries.filter((entry) => !items.some((item) => sameItem(entry, item)));
}

/** Copies the project's own triggers and modifiers onto the listed items they belong to. */
export function CarryOwnedGear(entries, items)
{
    const fields = [gearFields.triggers, gearFields.modifiers];
    for (const item of items)
    {
        const owned = entries.find((entry) => sameItem(entry, item));
        for (const field of fields)
        {
            carryField(owned, item, field);
        }
    }
}

/** What a change to the project's equipment files changes: one text of the files that hold them. */
export function ContentKey(content)
{
    const paths = ContentPaths(content, config.files);
    return [paths.weapons, paths.armour, paths.gear, paths.packages, paths.types]
        .map((file) => content[file] ?? config.emptyText)
        .join(config.contentJoin);
}

/**
 * The equipment the project's own files hold, as roster entries.
 * @param {object} content The project's game content, path to text.
 * @returns {object[]} The entries, each flagged as the project's own.
 */
export function ProjectOwnedItemEntries(content)
{
    const key = ContentKey(content ?? {});
    if (cache.key !== key)
    {
        cache.key = key;
        cache.entries = ownedEntries(content ?? {});
    }
    return cache.entries;
}
