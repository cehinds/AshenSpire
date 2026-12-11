// What the features do to a game file: the scene graph, module lists and module settings the game
// boots with, the title entries it shows and what Score Studio and validation skip.
import {
    AllFeatures,
    DisabledFeatureIds,
    FeatureById,
    FeatureSwitches,
    StartModeId,
    StartModes,
} from './featureState.js';

const SCENES_KEY = 'scenes';
const MODULES_KEY = 'modules';
const TRANSITIONS_KEY = 'transitions';
const ENTRY_KEY = 'entry';
const TRANSITION_SEPARATOR = '.';
const NOTE_PREFIX = '$';

function offFeatures(game)
{
    return DisabledFeatureIds(game).map((featureId) =>
    {
        return FeatureById(featureId);
    });
}

function collect(features, key)
{
    return features.flatMap((feature) =>
    {
        return feature[key];
    });
}

function onFeatures(game)
{
    const off = new Set(DisabledFeatureIds(game));

    return AllFeatures().filter((feature) =>
    {
        return !off.has(feature.id);
    });
}

// Ids a disabled feature claims that no enabled feature also claims.
function onlyOffIds(game, key)
{
    const kept = new Set(collect(onFeatures(game), key));

    return [...new Set(collect(offFeatures(game), key))].filter((id) =>
    {
        return !kept.has(id);
    });
}

/** The Game rules section ids that stay hidden while their features are off. */
export function HiddenSectionIds(game)
{
    return onlyOffIds(game, 'sections');
}

/** The validator ids content validation skips while their features are off. */
export function GatedValidatorIds(game)
{
    return onlyOffIds(game, 'validators');
}

/** The title entries (data-title-action) that stay hidden while their features are off. */
export function HiddenMenuActions(game)
{
    return onlyOffIds(game, 'menuActions');
}

/** The content file paths a feature that is off owns; their data stays, nothing reads it. */
export function IdleFilePaths(game)
{
    return onlyOffIds(game, 'files');
}

function removedSceneIds(game)
{
    return new Set(collect(offFeatures(game), SCENES_KEY));
}

function passThroughOf(game)
{
    return Object.assign({}, ...offFeatures(game).map((feature) =>
    {
        return feature.passThrough;
    }));
}

// Follows a removed scene through its pass-through transition until a scene that stays, or null.
function landingScene(sceneId, context)
{
    let current = sceneId;
    for (let step = 0; step <= context.stepLimit; step += 1)
    {
        if (!context.removed.has(current))
        {
            return current;
        }
        const transition = context.passThrough[current];
        const next = context.scenes[current]?.[TRANSITIONS_KEY]?.[transition];
        if (!next)
        {
            return null;
        }
        current = next;
    }

    return null;
}

function rewiredTransitions(scene, context)
{
    const result = {};
    for (const [name, target] of Object.entries(scene[TRANSITIONS_KEY] ?? {}))
    {
        const landing = name.startsWith(NOTE_PREFIX)
            ? target
            : landingScene(target, context);
        if (landing)
        {
            result[name] = landing;
        }
    }

    return result;
}

function droppedTransitions(game)
{
    return new Set(collect(offFeatures(game), 'transitions'));
}

function prunedModules(scene, offModules)
{
    if (!scene[MODULES_KEY])
    {
        return scene;
    }

    return {
        ...scene,
        [MODULES_KEY]: scene[MODULES_KEY].filter((moduleId) =>
        {
            return !offModules.has(moduleId);
        }),
    };
}

function prunedScenes(game)
{
    const scenes = game[SCENES_KEY] ?? {};
    const removed = removedSceneIds(game);
    const offModules = new Set(onlyOffIds(game, 'modules'));
    const dropped = droppedTransitions(game);
    const context = {
        scenes,
        removed,
        passThrough: passThroughOf(game),
        stepLimit: Object.keys(scenes).length,
    };
    const result = {};
    for (const [sceneId, scene] of Object.entries(scenes))
    {
        if (removed.has(sceneId))
        {
            continue;
        }
        const kept = prunedModules(scene, offModules);
        const transitions = rewiredTransitions(kept, context);
        for (const name of Object.keys(transitions))
        {
            if (dropped.has(sceneId + TRANSITION_SEPARATOR + name))
            {
                delete transitions[name];
            }
        }
        result[sceneId] = {
            ...kept,
            [TRANSITIONS_KEY]: transitions,
        };
    }

    return result;
}

function moduleWithFlag(current, flag)
{
    const settings = typeof current === 'object' && current !== null
        ? current
        : {};

    return {
        ...settings,
        [flag.setting]: flag.off,
    };
}

function withFlags(game)
{
    const flags = collect(offFeatures(game), 'flags');
    const modules = { ...game[MODULES_KEY] };
    for (const flag of flags)
    {
        if (modules[flag.module] !== false)
        {
            modules[flag.module] = moduleWithFlag(modules[flag.module], flag);
        }
    }

    return modules;
}

function withStartMode(game, scenes)
{
    const mode = StartModes().modes[StartModeId(game)];
    if (!mode?.rewrites)
    {
        return scenes;
    }
    const token = StartModes().sceneToken;
    const result = structuredClone(scenes);
    for (const rewrite of mode.rewrites)
    {
        const target = rewrite.to === token
            ? mode.scene
            : rewrite.to;
        if (result[rewrite.scene] && result[target])
        {
            result[rewrite.scene][TRANSITIONS_KEY][rewrite.transition] = target;
        }
    }

    return result;
}

function entryOf(game, scenes)
{
    if (scenes[game[ENTRY_KEY]])
    {
        return game[ENTRY_KEY];
    }
    const mode = StartModes().modes[StartModeId(game)];

    return mode?.scene ?? game[ENTRY_KEY];
}

/**
 * The game file the game boots with: scenes, modules and module settings of the features that
 * are on, and the start mode's transitions. A game file with no switches comes back the same.
 */
export function EffectiveGame(game)
{
    if (Object.keys(FeatureSwitches(game)).length === 0)
    {
        return game;
    }
    const scenes = withStartMode(game, prunedScenes(game));

    return {
        ...game,
        [MODULES_KEY]: withFlags(game),
        [SCENES_KEY]: scenes,
        [ENTRY_KEY]: entryOf(game, scenes),
    };
}
