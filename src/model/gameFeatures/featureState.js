// Which features are on: the registry (games/ashenspire/content/gameFeatures.json), the switches a
// game file holds under its `features` key, and the dependency walk between features.
import { gameFeatures as config } from '../../content/generated/gameFeatures.js';

const STATE_KEY = config.stateKey;
const ENABLED_KEY = config.enabledKey;
const START_MODE_KEY = config.startModeKey;
const EMPTY_LIST = Object.freeze([]);
const EMPTY_RECORD = Object.freeze({});

function normalizeFeature(feature)
{
    const lists = Object.fromEntries(config.listKeys.map((key) =>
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

const FEATURES = Object.freeze(config.features.map(normalizeFeature));
const BY_ID = new Map(FEATURES.map((feature) =>
{
    return [
        feature.id,
        feature,
    ];
}));

/** Every feature, with its list fields filled in. */
export function AllFeatures()
{
    return FEATURES;
}

/** The registry's start modes block. */
export function StartModes()
{
    return config.startModes;
}

/** The registry's problem messages. */
export function FeatureMessages()
{
    return config.messages;
}

/** The feature with this id, or undefined. */
export function FeatureById(featureId)
{
    return BY_ID.get(featureId);
}

/** The switches a game file holds (empty when it holds none). */
export function FeatureSwitches(game)
{
    return game?.[STATE_KEY] ?? EMPTY_RECORD;
}

/** Whether a feature is on in this game file: locked is always on, else switch then default. */
export function IsFeatureOn(game, featureId)
{
    const feature = BY_ID.get(featureId);
    if (!feature)
    {
        return false;
    }
    if (feature.locked)
    {
        return true;
    }
    const stored = FeatureSwitches(game)[ENABLED_KEY]?.[featureId];

    return typeof stored === 'boolean'
        ? stored
        : feature.default;
}

/** The ids of the features that are off in this game file. */
export function DisabledFeatureIds(game)
{
    return FEATURES
        .filter((feature) =>
        {
            return !IsFeatureOn(game, feature.id);
        })
        .map((feature) =>
        {
            return feature.id;
        });
}

/** The start mode a game file holds, else the registry's default. */
export function StartModeId(game)
{
    return FeatureSwitches(game)[START_MODE_KEY] ?? config.startModes.default;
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

/** Every feature that needs this one, directly or through another. */
export function DependentsOf(featureId)
{
    return walk(featureId, (current) =>
    {
        return FEATURES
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

/** Every feature this one needs, directly or through another. */
export function RequirementsOf(featureId)
{
    return walk(featureId, (current) =>
    {
        return BY_ID.get(current)?.requires ?? EMPTY_LIST;
    });
}

/**
 * What switching a feature changes: itself and the features that must follow it.
 * Off takes its dependents off too; on brings what it needs on too.
 * @returns {{ id: string, enabled: boolean, ids: string[], follow: string[] }}
 */
export function SwitchPlan(game, featureId, enabled)
{
    const related = enabled
        ? RequirementsOf(featureId)
        : DependentsOf(featureId);
    const follow = related.filter((id) =>
    {
        return IsFeatureOn(game, id) !== enabled;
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

function withSwitch(enabledMap, feature, enabled)
{
    if (enabled === feature.default)
    {
        delete enabledMap[feature.id];
        return;
    }
    enabledMap[feature.id] = enabled;
}

/**
 * The game file with a feature switched, and whatever must follow it. Switches equal to the
 * default are removed, so switching off and on again returns the file unchanged.
 * @returns {object} A new game file; an unknown or locked feature changes nothing.
 */
export function WithFeatureSwitched(game, featureId, enabled)
{
    const feature = BY_ID.get(featureId);
    const next = structuredClone(game);
    if (!feature || feature.locked)
    {
        return next;
    }
    const plan = SwitchPlan(game, featureId, enabled);
    const switches = next[STATE_KEY] ?? {};
    const enabledMap = switches[ENABLED_KEY] ?? {};
    for (const id of plan.ids)
    {
        withSwitch(enabledMap, BY_ID.get(id), enabled);
    }
    return withSwitches(next, switches, enabledMap);
}

function withSwitches(game, switches, enabledMap)
{
    if (Object.keys(enabledMap).length > 0)
    {
        switches[ENABLED_KEY] = enabledMap;
    }
    else
    {
        delete switches[ENABLED_KEY];
    }
    if (Object.keys(switches).length > 0)
    {
        game[STATE_KEY] = switches;
    }
    else
    {
        delete game[STATE_KEY];
    }

    return game;
}
