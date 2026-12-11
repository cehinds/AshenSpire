// The files the open project drafted (state.gameContent), read as records, so every picker that
// lists a drafted file reads it the same way.
import { ParseCsvTable } from '../contentEditor/csvText.js';
import { state } from './studioState.js';

const NO_ROWS = [];
const EMPTY_CELL = '';

/** The drafted text of the file whose path ends with `pathEnd`, or null when none is drafted. */
export function DraftedText(pathEnd)
{
    const drafts = state.gameContent || {};
    const path = Object.keys(drafts).find((candidate) => candidate.endsWith(pathEnd));
    const text = path
        ? drafts[path]
        : null;
    return typeof text === typeof EMPTY_CELL
        ? text
        : null;
}

/** The rows of a drafted CSV file as { column: cell } records; none when it is not drafted. */
export function DraftedCsvRecords(pathEnd)
{
    const text = DraftedText(pathEnd);
    if (!text)
    {
        return NO_ROWS;
    }
    const { columns, rows } = ParseCsvTable(text);
    return rows.map((cells) => Object.fromEntries(columns.map((column, index) => [
        column,
        cells[index] ?? EMPTY_CELL,
    ])));
}

/** The items of a drafted JSON list file; none when it is not drafted or not a list. */
export function DraftedJsonRecords(pathEnd)
{
    const text = DraftedText(pathEnd);
    if (!text)
    {
        return NO_ROWS;
    }
    try
    {
        const parsed = JSON.parse(text);
        return Array.isArray(parsed)
            ? parsed
            : NO_ROWS;
    }
    catch
    {
        return NO_ROWS;
    }
}
