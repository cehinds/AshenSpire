// A custom tag made in Score Studio becomes a node of the tag tree at build time, so the tag
// validator and the tag stamping accept it like any other tag. The parent node and the chip it
// wears are data in games/ashenspire/content/settings/cards.json#balanceCustomTags; nothing here names a game.

const EMPTY = '';

function nodeFor(tag, config, template)
{
    return {
        ...Object.fromEntries(Object.keys(template).map((key) => [key, EMPTY])),
        id: tag.id,
        parentId: config.parentNode,
        label: tag.name || tag.id,
        color: config.chip.color,
        glyph: config.chip.glyph,
        blurb: tag.blurb || EMPTY,
    };
}

/**
 * The node rows the custom tags add to the tag tree. A tag whose id is already a node (a tag
 * that only carries triggers) adds none. Throws by name when the parent node is missing.
 */
export function CustomTagNodes(config, nodes)
{
    const tags = Array.isArray(config?.tags)
        ? config.tags
        : [];
    if (!tags.length)
    {
        return [];
    }
    const known = new Set(nodes.map((node) => node.id));
    if (!known.has(config.parentNode))
    {
        throw new Error(
            `balanceCustomTags: parentNode '${config.parentNode}' is not a node in nodes.csv`,
        );
    }
    const [template] = nodes;
    return tags
        .filter((tag) => tag?.id && !known.has(tag.id))
        .map((tag) => nodeFor(tag, config, template));
}
