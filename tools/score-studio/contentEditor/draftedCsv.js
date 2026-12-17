// A CSV draft saved before the game gained a column gets the column back: the header gains it
// and each row takes the game's value for the row with the same id, or a blank.
import { FormatCsvLike, ParseCsvTable } from './csvText.js';

const ID_COLUMN = 0;
const BLANK = '';

function gainedColumns(draft, current)
{
    return current.columns.filter((column) => !draft.columns.includes(column));
}

function currentValues(current, columns)
{
    const indexes = columns.map((column) => current.columns.indexOf(column));
    const byId = new Map();
    for (const row of current.rows)
    {
        byId.set(row[ID_COLUMN], indexes.map((index) => row[index] ?? BLANK));
    }
    return {
        ValuesFor: (id) => byId.get(id) ?? columns.map(() => BLANK),
    };
}

function paddedRow(row, width)
{
    return Array.from(
        { length: width },
        (blank, index) => row[index] ?? BLANK,
    );
}

/** The draft's CSV text with every column the game's text has and the draft lacks added. */
export function MergedCsvDraftText(text, current)
{
    if (current === null || current === undefined)
    {
        return text;
    }
    const draft = ParseCsvTable(text);
    const gained = gainedColumns(draft, ParseCsvTable(current));
    if (draft.columns.length === 0 || gained.length === 0)
    {
        return text;
    }
    const values = currentValues(ParseCsvTable(current), gained);
    const width = draft.columns.length;
    return FormatCsvLike(
        text,
        {
            columns: [...draft.columns, ...gained],
            rows: draft.rows.map((row) => [
                ...paddedRow(row, width),
                ...values.ValuesFor(row[ID_COLUMN]),
            ]),
        },
    );
}
