// Every map field the content editor config names, with where it sits, for parity tests.
const MAP_TYPE = 'map';
const PATH_JOIN = '.';

function collectMapFields(node, where, found)
{
    if (!node || typeof node !== 'object')
    {
        return;
    }
    if (node.type === MAP_TYPE)
    {
        found.push({
            where,
            field: node,
        });
    }
    for (const [key, child] of Object.entries(node))
    {
        collectMapFields(child, `${where}${PATH_JOIN}${stepName(node, key, child)}`, found);
    }
}

// A list item is named by its section id or field path, so inserting a section moves nothing.
function stepName(node, key, child)
{
    if (!Array.isArray(node))
    {
        return key;
    }
    return child?.id ?? child?.path ?? key;
}

/** `{ where, field }` for each map field in the config that `keep(field)` accepts. */
export function MapFieldsOf(editorConfig, keep = () => true)
{
    const found = [];
    collectMapFields(editorConfig, '', found);
    return found.filter(({ field }) => keep(field));
}
