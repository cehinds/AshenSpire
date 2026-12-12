// The overlay's way into the game's CSV tables: rows are found by column name and dropped or
// blanked in place, and the file's comment lines and its other rows stay as they were.
import { OverlayWords } from './project-overlay-config.mjs';

const {
    csvWords,
    lineEnd,
} = OverlayWords;

// The raw text of each cell, quotes kept, so a line can be written back unchanged.
function rawCellsOf(line)
{
    const cells = [];
    let current = csvWords.empty;
    let quoted = false;
    for (const character of line)
    {
        quoted = character === csvWords.quote
            ? !quoted
            : quoted;
        if (character === csvWords.comma && !quoted)
        {
            cells.push(current);
            current = csvWords.empty;
        }
        else
        {
            current += character;
        }
    }
    cells.push(current);
    return cells;
}

function unquoted(raw)
{
    const text = raw.trim();
    const isQuoted = text.length > 1
        && text.startsWith(csvWords.quote)
        && text.endsWith(csvWords.quote);
    return isQuoted
        ? text.slice(1, -1).replaceAll(csvWords.escapedQuote, csvWords.quote)
        : text;
}

function cellsOf(line)
{
    return rawCellsOf(line).map(unquoted);
}

function isDataLine(line)
{
    const trimmed = line.trim();
    return trimmed !== csvWords.empty && !trimmed.startsWith(csvWords.comment);
}

/**
 * Reads a CSV file's text into its lines, the header and the data lines' places.
 * @param {string} text The file text.
 * @returns {{ lines: string[], header: string[], dataAt: number[] }} The document.
 */
export function ParseCsvDocument(text)
{
    const lines = text.split(csvWords.lineBreak);
    const dataAt = lines.map((line, index) => index).filter((index) => isDataLine(lines[index]));
    const header = dataAt.length
        ? cellsOf(lines[dataAt[0]])
        : [];
    return {
        lines,
        header,
        dataAt: dataAt.slice(1),
    };
}

/**
 * The file text of a document.
 * @param {{ lines: string[] }} document The document.
 * @returns {string} The text.
 */
export function CsvDocumentText(document)
{
    return document.lines.join(lineEnd);
}

function rowsOf(document)
{
    return document.dataAt.map((index) => ({
        index,
        cells: cellsOf(document.lines[index]),
    }));
}

function valueAt(document, row, column)
{
    const place = document.header.indexOf(column);
    return place < 0
        ? undefined
        : row.cells[place];
}

function rowIsIn(document, row, rule, ids)
{
    const where = rule.where ?? {};
    const matches = Object.entries(where)
        .every(([column, value]) => valueAt(document, row, column) === value);
    return matches && ids.has(valueAt(document, row, rule.column));
}

/**
 * Drops the rows whose column holds a removed id, and, when the rule names a where, only those
 * rows whose other columns hold the given values.
 * @param {object} document The CSV document.
 * @param {Set<string>} ids The removed ids.
 * @param {object} rule column, optionally where (column: value).
 * @returns {object[]} The dropped rows, each as an object keyed by column name.
 */
export function DropCsvRows(document, ids, rule)
{
    const gone = rowsOf(document).filter((row) => rowIsIn(document, row, rule, ids));
    const dropped = new Set(gone.map((row) => row.index));
    document.lines = document.lines.filter((line, index) => !dropped.has(index));
    document.dataAt = document.dataAt
        .filter((index) => !dropped.has(index))
        .map((index) => index - [...dropped].filter((before) => before < index).length);
    return gone.map((row) => Object.fromEntries(document.header
        .map((name, place) => [name, row.cells[place]])));
}

/**
 * Empties the column's cell in the rows that hold a removed id there.
 * @param {object} document The CSV document.
 * @param {Set<string>} ids The removed ids.
 * @param {object} rule column.
 * @returns {void}
 */
export function ClearCsvCells(document, ids, rule)
{
    const place = document.header.indexOf(rule.column);
    for (const row of rowsOf(document).filter((candidate) => ids.has(candidate.cells[place])))
    {
        const raw = rawCellsOf(document.lines[row.index]);
        raw[place] = csvWords.empty;
        document.lines[row.index] = raw.join(csvWords.comma);
    }
}

/**
 * Renames an id in the column, in the rows the rule's where selects.
 * @param {object} document The CSV document.
 * @param {{ from: string, to: string }} change The old and new id.
 * @param {object} rule column, and optionally where.
 * @returns {void}
 */
export function RenameCsvCells(document, change, rule)
{
    const place = document.header.indexOf(rule.column);
    const held = new Set([change.from]);
    for (const row of rowsOf(document).filter((candidate) => rowIsIn(document, candidate, rule, held)))
    {
        const raw = rawCellsOf(document.lines[row.index]);
        raw[place] = raw[place].replace(change.from, change.to);
        document.lines[row.index] = raw.join(csvWords.comma);
    }
}

/**
 * Sets cells of the rows whose rule column holds the id (and whose where columns match).
 * @param {object} document The CSV document.
 * @param {string} id The id the rule column holds.
 * @param {object} rule column, and optionally where.
 * @param {object} values New cell text by column name.
 * @returns {void}
 */
export function SetCsvCells(document, id, rule, values)
{
    const held = new Set([id]);
    for (const row of rowsOf(document).filter((candidate) => rowIsIn(document, candidate, rule, held)))
    {
        const raw = rawCellsOf(document.lines[row.index]);
        for (const [column, text] of Object.entries(values))
        {
            const place = document.header.indexOf(column);
            if (place >= 0)
            {
                raw[place] = text;
            }
        }
        document.lines[row.index] = raw.join(csvWords.comma);
    }
}

/**
 * Appends rows (objects keyed by column name) to a document after its last line with data.
 * @param {object} document The CSV document.
 * @param {object[]} rows The rows to add.
 * @returns {void}
 */
export function AppendCsvRows(document, rows)
{
    const lastData = document.dataAt.length
        ? document.dataAt[document.dataAt.length - 1]
        : document.lines.length - 1;
    const lines = rows.map((row) => document.header
        .map((column) => row[column] ?? csvWords.empty)
        .join(csvWords.comma));
    document.lines.splice(lastData + 1, 0, ...lines);
    document.dataAt.push(...lines.map((line, index) => lastData + 1 + index));
}
