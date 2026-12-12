// A project character's creation entry comes from its own loadout: the relics on its class row,
// the armour, hand and relic lists it is created from, and the hands of its baseline kit.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    OverlayWords,
    ExpandGameTokens,
} from './project-overlay-config.mjs';
import {
    CsvDocumentText,
    ParseCsvDocument,
    SetCsvCells,
} from './project-overlay-csv.mjs';
import {
    ReadOverlayFile,
    WriteOverlayFile,
} from './project-overlay-files.mjs';

const {
    encoding,
    jsonIndent,
    lineEnd,
    pathSeparator,
} = OverlayWords;

function filled(loadout, fields)
{
    return [...new Set(fields.map((field) => loadout?.[field]).filter(Boolean))];
}

function writeJson(context, file, value)
{
    WriteOverlayFile(context, file, JSON.stringify(value, null, jsonIndent) + lineEnd);
}

function setClassRowRelics(context, record, words)
{
    const file = ExpandGameTokens(words.classesFile, context.config.gameId);
    const rows = JSON.parse(ReadOverlayFile(context, file));
    const row = rows.find((candidate) => candidate.id === record.id);
    for (const [column, field] of Object.entries(words.creation.classRowFields))
    {
        if (row && record.loadout?.[field])
        {
            row[column] = record.loadout[field];
        }
    }
    writeJson(context, file, rows);
}

// The game's minimum choices per list never exceeds what the project's classes offer, so the
// content the build writes still validates.
function lowerMinimumChoices(document, creation)
{
    const classes = Object.values(document[creation.creationKey] ?? {});
    const lengths = classes.flatMap((entry) =>
    {
        return Object.keys(creation.creationLists).map((list) => entry[list]?.length ?? 0);
    });
    const shortest = Math.min(...lengths);
    const current = document[creation.minimumKey];
    if (Number.isFinite(current) && Number.isFinite(shortest) && shortest < current)
    {
        document[creation.minimumKey] = shortest;
    }
}

function setCreationLists(context, record, words)
{
    const { creation } = words;
    const file = ExpandGameTokens(creation.creationFile, context.config.gameId);
    const document = JSON.parse(ReadOverlayFile(context, file));
    const entry = document[creation.creationKey]?.[record.id];
    for (const [list, fields] of Object.entries(creation.creationLists))
    {
        const ids = filled(record.loadout, fields);
        if (entry && ids.length > 0)
        {
            entry[list] = ids;
        }
    }
    lowerMinimumChoices(document, creation);
    writeJson(context, file, document);
}

function setKitHands(context, record, words)
{
    const { creation } = words;
    const file = ExpandGameTokens(creation.kitsFile, context.config.gameId);
    const text = ReadOverlayFile(context, file);
    if (text === null || !record.loadout?.mainHand)
    {
        return;
    }
    const document = ParseCsvDocument(text);
    const hands = Object.fromEntries(Object.entries(creation.kitColumns)
        .map(([column, field]) => [column, record.loadout[field] ?? OverlayWords.csvWords.empty]));
    SetCsvCells(
        document,
        record.id,
        {
            column: creation.kitClassColumn,
            where: creation.kitWhere,
        },
        hands,
    );
    WriteOverlayFile(context, file, CsvDocumentText(document));
}

function totalOf(cell)
{
    return Object.values(cell).reduce((sum, value) => sum + value, 0);
}

function floorOf(mode, forbid)
{
    return mode.belowBaseline === forbid
        ? Math.max(mode.minimum, mode.baseline)
        : mode.minimum;
}

// Points go one at a time to the attribute with the highest weight per point it holds, up to the
// mode's ceiling, so the cell sums to the mode's total and stays inside its limits.
function allocate({
    total,
    weights,
    floor,
    ceiling,
})
{
    const points = Object.fromEntries(Object.keys(weights).map((name) => [name, floor]));
    let left = total - floor * Object.keys(weights).length;
    while (left > 0)
    {
        const open = Object.keys(points).filter((name) => points[name] < ceiling);
        if (open.length === 0)
        {
            break;
        }
        const next = open.sort((first, second) =>
        {
            return weights[second] / (points[second] + 1) - weights[first] / (points[first] + 1);
        })[0];
        points[next] += 1;
        left -= 1;
    }
    return points;
}

function presetCell({
    record,
    total,
    mode,
    creation,
})
{
    const weights = Object.fromEntries(Object.entries(record.attributes)
        .map(([name, value]) => [name, value + creation.presetBaseWeight]));
    return allocate({
        total,
        weights,
        floor: floorOf(mode, creation.forbidBelowBaseline),
        ceiling: mode.maximum,
    });
}

// A new character starts every attribute mode from the attributes it was made with.
function setPresetCells(context, record, words)
{
    const { creation } = words;
    const file = ExpandGameTokens(creation.presetsFile, context.config.gameId);
    const document = JSON.parse(ReadOverlayFile(context, file));
    // The game's own table, not the copy: removed classes leave a mode with no row to total.
    const own = JSON.parse(readFileSync(join(context.root, ...file.split(pathSeparator)), encoding));
    const modes = JSON.parse(ReadOverlayFile(
        context,
        ExpandGameTokens(creation.modesFile, context.config.gameId),
    ));
    const tables = document[creation.presetsKey] ?? {};
    for (const [modeId, cells] of Object.entries(tables))
    {
        const [sample] = Object.values(own[creation.presetsKey]?.[modeId] ?? {});
        if (sample && !(record.id in cells))
        {
            cells[record.id] = presetCell({
                record,
                total: totalOf(sample),
                mode: modes.find((candidate) => candidate.id === modeId),
                creation,
            });
        }
    }
    writeJson(context, file, document);
}

/**
 * Writes the creation entry of a project character from its loadout.
 * @param {object} context The assembly context.
 * @param {object} record The character record (its class id is already its own id).
 * @returns {void}
 */
export function ApplyCreationFromLoadout(context, record)
{
    const words = context.config.characterSheets;
    setClassRowRelics(context, record, words);
    setCreationLists(context, record, words);
    setKitHands(context, record, words);
    setPresetCells(context, record, words);
}
