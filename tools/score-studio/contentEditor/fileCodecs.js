// How an open file turns from text into an editable value and back, chosen by its extension.
import { FormatCsvLike, ParseCsvTable } from './csvText.js';
import { FormatJsonLike } from './jsonText.js';

const CSV_EXTENSION = '.csv';

const JSON_CODEC = {
    Parse: (text) => JSON.parse(text),
    Format: (
        originalText,
        value,
        indent,
    ) => FormatJsonLike(
        originalText,
        value,
        indent,
    ),
};

const CSV_CODEC = {
    Parse: (text) => ParseCsvTable(text),
    Format: (originalText, value) => FormatCsvLike(originalText, value),
};

/** True when a repo path names a CSV table, which opens as { columns, rows }. */
export function IsCsvPath(path)
{
    return String(path).toLowerCase().endsWith(CSV_EXTENSION);
}

// The codec for one repo path; JSON unless the path names a CSV table.
export function CodecFor(path)
{
    return IsCsvPath(path)
        ? CSV_CODEC
        : JSON_CODEC;
}
