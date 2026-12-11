// A project character's creation entry comes from its own loadout: the relics on its class row,
// the armour, hand and relic lists it is created from, and the hands of its baseline kit.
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
    jsonIndent,
    lineEnd,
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
}
