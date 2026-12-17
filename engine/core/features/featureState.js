// Which features are on: a game's feature registry, the switches its game file holds under the
// registry's state key, and the dependency walk between features. Nothing here names a game; the
// registry (a game package JSON file) is the only thing that does.
const EMPTY_LIST = Object.freeze([]);
const EMPTY_RECORD = Object.freeze({});

function normalizeFeature(feature, listKeys)
{
    const lists = Object.fromEntries(listKeys.map((key) =>
    {
        return [
            key,
            feature[key] ?? EMPTY_LIST,
        ];
    }));

    return Object.freeze({
        passThrough: EMPTY_RECORD,
        locked: false,
        ...feature,
        ...lists,
    });
}

/**
 * Prepares a raw registry: every feature gets its list fields, and ids resolve through a map.
 * @param {object} raw The registry JSON (stateKey, enabledKey, startModeKey, listKeys, startModes,
 * messages, features).
 * @returns {object} The registry the other functions of this folder take.
 */
export function NormalizeRegistry(raw)
{
    const features = Object.freeze(raw.features.map((feature) =>
    {
        return normalizeFeature(feature, raw.listKeys);
    }));

    return Object.freeze({
        stateKey: raw.stateKey,
        problemRoot: raw.problemRoot,
        keys: raw.keys,
        separators: raw.separators,
        notePrefix: raw.notePrefix,
        enabledKey: raw.enabledKey,
        startModeKey: raw.startModeKey,
        startModes: raw.startModes,
        messages: raw.messages,
        features,
        byId: new Map(features.map((feature) =>
        {
            return [
                feature.id,
                feature,
            ];
        })),
    });
}

/**
 * The switches a game file holds (empty when it holds none).
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {object} The stored switches.
 */
export function FeatureSwitches(registry, game)
{
    return game?.[registry.stateKey] ?? EMPTY_RECORD;
}

/**
 * Whether a feature is on in this game file: locked is always on, else switch then default.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @param {string} featureId The feature id.
 * @returns {boolean} True when the feature is on.
 */
export function IsFeatureOn(
    registry,
    game,
    featureId,
)
{
    const feature = registry.byId.get(featureId);
    if (!feature)
    {
        return false;
    }
    if (feature.locked)
    {
        return true;
    }
    const stored = FeatureSwitches(registry, game)[registry.enabledKey]?.[featureId];

    const isSwitch = stored === true || stored === false;

    return isSwitch
        ? stored
        : feature.default;
}

/**
 * The ids of the features that are off in this game file.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {string[]} The ids of the features that are off.
 */
export function DisabledFeatureIds(registry, game)
{
    return registry.features
        .filter((feature) =>
        {
            return !IsFeatureOn(
                registry,
                game,
                feature.id,
            );
        })
        .map((feature) =>
        {
            return feature.id;
        });
}

/**
 * The start mode a game file holds, else the registry's default.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {string} The start mode id.
 */
export function StartModeId(registry, game)
{
    return FeatureSwitches(registry, game)[registry.startModeKey] ?? registry.startModes.default;
}

function walk(startId, nextIds)
{
    const found = new Set();
    const pending = [startId];
    while (pending.length > 0)
    {
        const current = pending.pop();
        for (const next of nextIds(current))
        {
            if (!found.has(next) && next !== startId)
            {
                found.add(next);
                pending.push(next);
            }
        }
    }

    return [...found];
}

/**
 * Every feature that needs this one, directly or through another.
 * @param {object} registry The feature registry.
 * @param {string} featureId The feature id.
 * @returns {string[]} The ids of the dependent features.
 */
export function DependentsOf(registry, featureId)
{
    return walk(featureId, (current) =>
    {
        return registry.features
            .filter((feature) =>
            {
                return feature.requires.includes(current);
            })
            .map((feature) =>
            {
                return feature.id;
            });
    });
}

/**
 * Every feature this one needs, directly or through another.
 * @param {object} registry The feature registry.
 * @param {string} featureId The feature id.
 * @returns {string[]} The ids of the required features.
 */
export function RequirementsOf(registry, featureId)
{
    return walk(featureId, (current) =>
    {
        return registry.byId.get(current)?.requires ?? EMPTY_LIST;
    });
}

/**
 * What switching a feature changes: itself and the features that must follow it.
 * Off takes its dependents off too; on brings what it needs on too.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @param {string} featureId The feature id.
 * @param {boolean} enabled Whether the feature is switched on.
 * @returns {{ id: string, enabled: boolean, ids: string[], follow: string[] }}
 */
export function SwitchPlan(
    registry,
    game,
    featureId,
    enabled,
)
{
    const related = enabled
        ? RequirementsOf(registry, featureId)
        : DependentsOf(registry, featureId);
    const follow = related.filter((id) =>
    {
        return IsFeatureOn(
            registry,
            game,
            id,
        ) !== enabled;
    });

    return {
        id: featureId,
        enabled,
        ids: [
            featureId,
            ...follow,
        ],
        follow,
    };
}

function withSwitch(
    enabledMap,
    feature,
    enabled,
)
{
    if (enabled === feature.default)
    {
        delete enabledMap[feature.id];
        return;
    }
    enabledMap[feature.id] = enabled;
}

function withSwitches(
    registry,
    game,
    switches,
    enabledMap,
)
{
    if (Object.keys(enabledMap).length > 0)
    {
        switches[registry.enabledKey] = enabledMap;
    }
    else
    {
        delete switches[registry.enabledKey];
    }
    if (Object.keys(switches).length > 0)
    {
        game[registry.stateKey] = switches;
    }
    else
    {
        delete game[registry.stateKey];
    }

    return game;
}

/**
 * The game file with a feature switched, and whatever must follow it. Switches equal to the
 * default are removed, so switching off and on again returns the file unchanged.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @param {string} featureId The feature id.
 * @param {boolean} enabled Whether the feature is switched on.
 * @returns {object} A new game file; an unknown or locked feature changes nothing.
 */
export function WithFeatureSwitched(
    registry,
    game,
    featureId,
    enabled,
)
{
    const feature = registry.byId.get(featureId);
    const next = structuredClone(game);
    if (!feature || feature.locked)
    {
        return next;
    }
    const plan = SwitchPlan(
        registry,
        game,
        featureId,
        enabled,
    );
    const switches = next[registry.stateKey] ?? {};
    const enabledMap = switches[registry.enabledKey] ?? {};
    for (const id of plan.ids)
    {
        withSwitch(
            enabledMap,
            registry.byId.get(id),
            enabled,
        );
    }

    return withSwitches(
        registry,
        next,
        switches,
        enabledMap,
    );
}
