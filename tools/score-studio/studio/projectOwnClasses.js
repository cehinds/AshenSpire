// The classes the open project's draft added to the game's classes file.
import { state } from './studioState.js';
import names from './studioRecordSources.json' with { type: 'json' };

const NO_ROWS = [];
const CLASSES_FILE_END = names.classesFileEnd;

function classRows(texts)
{
    const paths = Object.keys(texts || {});
    const path = paths.find((candidate) => candidate.endsWith(CLASSES_FILE_END));
    try
    {
        const rows = JSON.parse(texts[path]);
        return Array.isArray(rows)
            ? rows
            : NO_ROWS;
    }
    catch
    {
        return NO_ROWS;
    }
}

// The classes the open project's draft added to the game's classes file, with their names.
export function ProjectOwnClasses()
{
    const stockRows = classRows(state.gameContentBases);
    if (stockRows.length === 0)
    {
        return NO_ROWS;
    }
    const stock = new Set(stockRows.map((row) => row.id));
    return classRows(state.gameContent).filter((row) => row?.id && !stock.has(row.id));
}
