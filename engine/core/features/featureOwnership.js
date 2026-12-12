// What each feature owns: the ops, events, statuses, fields, stat rows and stance bonus keys that
// only mean something while it is on. A feature file lists them under its `owns` key; nothing here
// names a game or a feature.
import { DisabledFeatureIds } from './featureState.js';

const EMPTY_LIST = Object.freeze([]);

function ownedIds(
    registry,
    feature,
    kind,
)
{
    return feature[registry.keys.owns]?.[kind] ?? EMPTY_LIST;
}

function ownedByAny(
    registry,
    features,
    kind,
)
{
    return features.flatMap((feature) =>
    {
        return ownedIds(
            registry,
            feature,
            kind,
        );
    });
}

function featuresWhere(
    registry,
    offIds,
    wantOff,
)
{
    return registry.features.filter((feature) =>
    {
        return offIds.has(feature.id) === wantOff;
    });
}

/**
 * The ids of one kind that hide in this game file: owned by an off feature and by no feature
 * that is on.
 * @param {object} registry The normalized feature registry.
 * @param {object} game The game file.
 * @param {string} kind The owned kind, such as ops or events.
 * @returns {Set<string>} The ids to hide.
 */
export function HiddenOwnedIds(
    registry,
    game,
    kind,
)
{
    const offIds = new Set(DisabledFeatureIds(registry, game));
    const kept = new Set(ownedByAny(
        registry,
        featuresWhere(
            registry,
            offIds,
            false,
        ),
        kind,
    ));
    const claimed = ownedByAny(
        registry,
        featuresWhere(
            registry,
            offIds,
            true,
        ),
        kind,
    );

    return new Set(claimed.filter((id) =>
    {
        return !kept.has(id);
    }));
}

/**
 * The items that stay visible: those whose id is not hidden. Nothing is deleted from the data.
 * @param {Array} items The option list or rows to filter.
 * @param {Set<string>} hiddenIds The ids to hide.
 * @param {Function} idOf Reads an item's owned id.
 * @returns {Array} The items still shown.
 */
export function WithoutHiddenIds(
    items,
    hiddenIds,
    idOf,
)
{
    if (hiddenIds.size === 0)
    {
        return items;
    }

    return items.filter((item) =>
    {
        return !hiddenIds.has(idOf(item));
    });
}

/**
 * The names of the features that are off and own this id, so a check can say which.
 * @param {object} registry The normalized feature registry.
 * @param {object} game The game file.
 * @param {string} kind The owned kind.
 * @param {string} id The id to look up.
 * @returns {string[]} The feature names, empty when the id is not hidden.
 */
export function OffOwnersOf(
    registry,
    game,
    kind,
    id,
)
{
    if (
        !HiddenOwnedIds(
            registry,
            game,
            kind,
        ).has(id)
    )
    {
        return [];
    }
    const offIds = new Set(DisabledFeatureIds(registry, game));

    return featuresWhere(
        registry,
        offIds,
        true,
    )
        .filter((feature) =>
        {
            return ownedIds(
                registry,
                feature,
                kind,
            ).includes(id);
        })
        .map((feature) =>
        {
            return feature[registry.keys.name];
        });
}

/**
 * The ids of rows that name the feature they need, when that feature is off. Rows such as an
 * action that carries requiresFeature already say what they belong to, so nothing is listed twice.
 * @param {object} registry The normalized feature registry.
 * @param {object} game The game file.
 * @param {Array<{id: string, feature: string}>} taggedRows The id and the feature it names.
 * @returns {Set<string>} The ids to hide.
 */
export function HiddenTaggedIds(
    registry,
    game,
    taggedRows,
)
{
    const offIds = new Set(DisabledFeatureIds(registry, game));

    return new Set(
        taggedRows
            .filter((row) =>
            {
                return offIds.has(row.feature);
            })
            .map((row) =>
            {
                return row.id;
            }),
    );
}
