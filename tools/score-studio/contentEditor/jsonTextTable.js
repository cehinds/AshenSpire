// A JSON file of words as a table, so the Wording editor can edit it like uiStrings.csv: one row
// per text leaf, its id the leaf's key path. Saving writes each row back to its own leaf.
import { FormatJsonLike } from './jsonText.js';

const STRING_TYPE = 'string';
const OBJECT_TYPE = 'object';
const EMPTY_CELL = '';
const EXTENSION_START = '.';
const FOLDER_SEPARATOR = '/';

// The id start of a file's rows: its name without extension, when the config asks for it.
function idPrefix(path, config)
{
    if (!config.idFromFileName)
    {
        return EMPTY_CELL;
    }
    const name = String(path).split(FOLDER_SEPARATOR).pop();
    const stem = name.slice(0, name.lastIndexOf(EXTENSION_START));
    return `${stem}${config.pathSeparator}`;
}

function textLeaves(node, keys, skipped)
{
    if (typeof node === STRING_TYPE)
    {
        const leaf = {
            keys,
            text: node,
        };
        return [leaf];
    }
    if (node === null || typeof node !== OBJECT_TYPE || Array.isArray(node))
    {
        return [];
    }
    return Object.keys(node)
        .filter((key) => !skipped.has(key))
        .flatMap((key) =>
            textLeaves(
                node[key],
                [
                    ...keys,
                    key,
                ],
                skipped,
            )
        );
}

function rowCells(columns, cells)
{
    return columns.map((column) => cells[column] ?? EMPTY_CELL);
}

function setLeaf(tree, keys, text)
{
    const parent = keys.slice(0, -1).reduce((node, key) => node?.[key], tree);
    const leaf = keys[keys.length - 1];
    if (typeof parent?.[leaf] === STRING_TYPE)
    {
        parent[leaf] = text;
    }
}

/** The codec for one file; `config` names the columns, skipped keys and id rules. */
export function JsonTextTableCodec(path, config)
{
    const map = config.columns;
    const columns = [
        map.id,
        map.extends,
        map.value,
    ];
    const prefix = idPrefix(path, config);
    const skipped = new Set(config.skipKeys || []);
    return {
        Parse: (text) =>
        {
            const leaves = textLeaves(JSON.parse(text), [], skipped);
            const rows = leaves.map(({ keys, text: words }) =>
            {
                const id = `${prefix}${keys.join(config.pathSeparator)}`;
                const cells = {
                    [map.id]: id,
                    [map.value]: words,
                };
                return rowCells(columns, cells);
            });
            return {
                columns,
                rows,
            };
        },
        Format: (
            originalText,
            table,
            indent,
        ) =>
        {
            const tree = JSON.parse(originalText);
            const idIndex = columns.indexOf(map.id);
            const valueIndex = columns.indexOf(map.value);
            for (const cells of table.rows)
            {
                const keys = cells[idIndex].slice(prefix.length).split(config.pathSeparator);
                setLeaf(tree, keys, cells[valueIndex]);
            }
            return FormatJsonLike(originalText, tree, indent);
        },
    };
}
