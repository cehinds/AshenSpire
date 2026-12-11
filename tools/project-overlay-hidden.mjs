// A class field the owner hid in Choose fields resolves to empty for a project character: the
// project class row is cloned from a template row, and the template's value must not leak into
// the game.
import {
    ExpandGameTokens,
    OverlayWords,
} from './project-overlay-config.mjs';
import {
    ReadOverlayFile,
    WriteOverlayFile,
} from './project-overlay-files.mjs';

const {
    jsonIndent,
    lineEnd,
} = OverlayWords;

// The class fields the project hid and the game can do without.
function blankedFields(context, words)
{
    const hidden = context.payload[words.layoutField]?.[words.hiddenKey]?.[words.kind] ?? [];

    return hidden
        .filter((id) => id.startsWith(words.prefix))
        .map((id) => id.slice(words.prefix.length))
        .filter((field) => words.blankable.includes(field));
}

/**
 * Removes the hidden, blankable fields from a project character's class row.
 * @param {object} context The assembly context.
 * @param {object} record The character record (its class id is already its own id).
 * @returns {object | null} The class row as written, or null when it is not in the file.
 */
export function BlankHiddenClassFields(context, record)
{
    const sheets = context.config.characterSheets;
    const words = sheets.hiddenClassFields;
    const file = ExpandGameTokens(sheets.classesFile, context.config.gameId);
    const rows = JSON.parse(ReadOverlayFile(context, file));
    const row = rows.find((candidate) => candidate.id === record.id);
    if (!row)
    {
        return null;
    }
    for (const field of blankedFields(context, words))
    {
        row[field] = Array.isArray(row[field]) ? [] : undefined;
    }
    WriteOverlayFile(context, file, JSON.stringify(rows, null, jsonIndent) + lineEnd);

    return row;
}
