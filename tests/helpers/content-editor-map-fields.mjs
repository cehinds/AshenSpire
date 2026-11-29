// Every map field the content editor config names, with where it sits, for parity tests.
const MAP_TYPE = 'map';
const PATH_JOIN = '.';
const CONFIG_ROOT = '';
const OBJECT_TYPE = 'object';

function collectMapFields(
    node,
    where,
    found,
)
{
    if (!node || typeof node !== OBJECT_TYPE)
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
        const step = stepName(
            node,
            key,
            child,
        );
        collectMapFields(
            child,
            `${where}${PATH_JOIN}${step}`,
            found,
        );
    }
}

// A list item is named by its section id or field path, so inserting a section moves nothing.
function stepName(
    node,
    key,
    child,
)
{
    if (!Array.isArray(node))
    {
        return key;
    }
    const sectionId = child?.id;
    const fieldPath = child?.path;
    return sectionId ?? fieldPath ?? key;
}

// `{ where, field }` for each map field in the config that `keep(field)` accepts.
export function MapFieldsOf(editorConfig, keep = () => true)
{
    const found = [];
    collectMapFields(
        editorConfig,
        CONFIG_ROOT,
        found,
    );
    return found.filter(({ field }) => keep(field));
}
