// The searchable lists for one migration mapping row. Sources: current attributes first, then
// retired ids named by the shipped migrations, then ids the draft already uses. Targets: current
// attributes first, then the target ids the draft already holds.
import { ToTargetIds } from '../../../src/model/attributeMigrationTargets.js';

function collectIds(
    attributes,
    migrations,
    mappings,
)
{
    const currentIds = attributes.map(attribute => attribute.id);
    const retiredIds = migrations.flatMap(migration => migration.from ?? []);
    const draftIds = mappings.flatMap(mapping => mapping.from ?? []);
    return [
        ...currentIds,
        ...retiredIds,
        ...draftIds,
    ];
}

function labelledItems(attributes, ids)
{
    const labelById = new Map(attributes.map(attribute => [attribute.id, attribute.label]));
    return [...new Set(ids)].map(id => (
        {
            id,
            label: labelById.get(id) || id,
        }
    ));
}

/** Items for the source dropdown: the de-duplicated union, labelled where a label is known. */
export function MigrationSourceItems(
    attributes,
    migrations,
    mappings,
)
{
    return labelledItems(attributes, collectIds(attributes, migrations, mappings));
}

/** Items for the target dropdown: current attributes, then the ids the draft already targets. */
export function MigrationTargetItems(
    attributes,
    mappings,
)
{
    const currentIds = attributes.map(attribute => attribute.id);
    const draftIds = mappings.flatMap(mapping => ToTargetIds(mapping.to));
    return labelledItems(attributes, [...currentIds, ...draftIds]);
}

/**
 * The target a typed id would add: the text with characters outside the id pattern removed, or
 * null when nothing is left or the list already has that id.
 */
export function NewTargetItem(
    text,
    items,
    sanitizeRegex,
)
{
    const id = text.trim().replace(sanitizeRegex, '');
    if (!id || items.some(item => item.id === id))
    {
        return null;
    }
    return {
        id,
        label: id,
    };
}
