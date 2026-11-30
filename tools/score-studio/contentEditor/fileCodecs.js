// How an open file turns from text into an editable value and back: chosen by its extension,
// or by the codec a section names in its config.
import { FormatCsvLike, ParseCsvTable } from './csvText.js';
import { FormatJsonLike } from './jsonText.js';
import { JsonTextTableCodec } from './jsonTextTable.js';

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

// Codecs a section may name by kind; each is built for one path from the section's config.
const NAMED_CODECS = {
    jsonTextTable: JsonTextTableCodec,
};

// The codec for one repo path: the one its codec config names, else JSON unless it is a CSV.
export function CodecFor(path, codecConfig = null)
{
    const namedCodec = NAMED_CODECS[codecConfig?.kind];
    if (namedCodec)
    {
        return namedCodec(path, codecConfig);
    }
    return String(path).toLowerCase().endsWith(CSV_EXTENSION)
        ? CSV_CODEC
        : JSON_CODEC;
}
