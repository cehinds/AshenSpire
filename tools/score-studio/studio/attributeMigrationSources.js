// The searchable source list for one migration mapping row: current attributes first, then
// retired ids named by the shipped migrations, then ids the draft already uses.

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

/** Items for the source dropdown: the de-duplicated union, labelled where a label is known. */
export function MigrationSourceItems(
    attributes,
    migrations,
    mappings,
)
{
    const labelById = new Map(attributes.map(attribute => [attribute.id, attribute.label]));
    const uniqueIds = [...new Set(collectIds(attributes, migrations, mappings))];
    return uniqueIds.map(id => (
        {
            id,
            label: labelById.get(id) || id,
        }
    ));
}
