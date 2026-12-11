// The tags the open project drafted in the tag tree (nodes.csv, the file the Game rules Tags
// section edits), shaped like the built registry's tags, so every tag picker draws the one list.
import config from './draftTagNodes.json' with { type: 'json' };
import { DraftedCsvRecords, DraftedText } from './draftedRecords.js';
import { UseTagListExtender } from './studioCore.js';

const { columns } = config;
const NO_NODES = [];
const merged = {
    built: null,
    drafted: NO_NODES,
    tags: NO_NODES,
};
const cache = {
    text: null,
    nodes: NO_NODES,
};

/** The drafted tag-tree path ending, so a writer can tell when the tag list changed. */
export const DraftTagNodesPath = config.pathEnd;

function readNodes()
{
    return DraftedCsvRecords(config.pathEnd)
        .filter((row) => row[columns.id] && row[columns.parent])
        .map((row) => (
            {
                id: row[columns.id],
                label: row[columns.label],
                color: row[columns.color],
                glyph: row[columns.glyph],
                blurb: row[columns.blurb],
                parentId: row[columns.parent],
            }
        ));
}

/**
 * { id, label, color, glyph, blurb, parentId } per drafted non-root node of the tag tree.
 * Parsed once per draft text, since the registry getter asks on every tag lookup.
 */
export function DraftTagNodes()
{
    const text = DraftedText(config.pathEnd);
    if (text !== cache.text)
    {
        cache.text = text;
        cache.nodes = text
            ? readNodes()
            : NO_NODES;
    }
    return cache.nodes;
}

/** The built tags, then the drafted ones whose id the built list lacks; same lists, same array. */
export function WithDraftTagNodes(builtTags)
{
    const drafted = DraftTagNodes();
    if (!drafted.length)
    {
        return builtTags;
    }
    if (merged.built !== builtTags || merged.drafted !== drafted)
    {
        const known = new Set((builtTags || []).map((tag) => tag.id));
        merged.built = builtTags;
        merged.drafted = drafted;
        merged.tags = [
            ...(builtTags || []),
            ...drafted.filter((tag) => !known.has(tag.id)),
        ];
    }
    return merged.tags;
}

UseTagListExtender(WithDraftTagNodes);
