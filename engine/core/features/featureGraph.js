// What the features do to a game file: the scene graph, module lists and module settings the game
// boots with, the title entries it shows and what a tool or validation skips.
import { DisabledFeatureIds, FeatureSwitches, StartModeId } from './featureState.js';

function offFeatures(registry, game)
{
    return DisabledFeatureIds(registry, game).map((featureId) =>
    {
        return registry.byId.get(featureId);
    });
}

function collect(features, key)
{
    return features.flatMap((feature) =>
    {
        return feature[key];
    });
}

function onFeatures(registry, game)
{
    const off = new Set(DisabledFeatureIds(registry, game));

    return registry.features.filter((feature) =>
    {
        return !off.has(feature.id);
    });
}

// Ids a disabled feature claims that no enabled feature also claims.
function onlyOffIds(
    registry,
    game,
    key,
)
{
    const kept = new Set(collect(onFeatures(registry, game), key));
    const claimed = new Set(collect(offFeatures(registry, game), key));

    return [...claimed].filter((id) =>
    {
        return !kept.has(id);
    });
}

/**
 * The Game rules section ids that stay hidden while their features are off.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {string[]} The hidden section ids.
 */
export function HiddenSectionIds(registry, game)
{
    return onlyOffIds(
        registry,
        game,
        registry.keys.sections,
    );
}

/**
 * The validator ids content validation skips while their features are off.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {string[]} The gated validator ids.
 */
export function GatedValidatorIds(registry, game)
{
    return onlyOffIds(
        registry,
        game,
        registry.keys.validators,
    );
}

/**
 * The title entries (data-title-action) that stay hidden while their features are off.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {string[]} The hidden menu actions.
 */
export function HiddenMenuActions(registry, game)
{
    return onlyOffIds(
        registry,
        game,
        registry.keys.menuActions,
    );
}

/**
 * The HUD part setting keys that stay hidden while their features are off.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {string[]} The hidden HUD part keys.
 */
export function HiddenHudParts(registry, game)
{
    return onlyOffIds(
        registry,
        game,
        registry.keys.hudParts,
    );
}

/**
 * The content file paths of features that are off; their data stays, nothing reads it.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {string[]} The idle content file paths.
 */
export function IdleFilePaths(registry, game)
{
    return onlyOffIds(
        registry,
        game,
        registry.keys.files,
    );
}

function passThroughOf(registry, game)
{
    return Object.assign(
        {},
        ...offFeatures(registry, game).map((feature) =>
        {
            return feature.passThrough;
        }),
    );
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
        const next = context.scenes[current]?.[context.keys.transitions]?.[transition];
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
    for (const [name, target] of Object.entries(scene[context.keys.transitions] ?? {}))
    {
        const landing = name.startsWith(context.notePrefix)
            ? target
            : landingScene(target, context);
        if (landing)
        {
            result[name] = landing;
        }
    }

    return result;
}

function prunedModules(
    scene,
    offModules,
    key,
)
{
    if (!scene[key])
    {
        return scene;
    }

    return {
        ...scene,
        [key]: scene[key].filter((moduleId) =>
        {
            return !offModules.has(moduleId);
        }),
    };
}

function prunedScene(
    scene,
    sceneId,
    parts,
)
{
    const { keys, separators } = parts.registry;
    const kept = prunedModules(
        scene,
        parts.offModules,
        keys.modules,
    );
    const transitions = rewiredTransitions(kept, parts.context);
    for (const name of Object.keys(transitions))
    {
        if (parts.dropped.has(sceneId + separators.transition + name))
        {
            delete transitions[name];
        }
    }

    return {
        ...kept,
        [keys.transitions]: transitions,
    };
}

function prunedScenes(registry, game)
{
    const { keys } = registry;
    const scenes = game[keys.scenes] ?? {};
    const off = offFeatures(registry, game);
    const context = {
        scenes,
        removed: new Set(collect(off, keys.scenes)),
        passThrough: passThroughOf(registry, game),
        stepLimit: Object.keys(scenes).length,
        keys,
        notePrefix: registry.notePrefix,
    };
    const parts = {
        registry,
        context,
        offModules: new Set(onlyOffIds(
            registry,
            game,
            keys.modules,
        )),
        dropped: new Set(collect(off, keys.transitions)),
    };
    const result = {};
    for (const [sceneId, scene] of Object.entries(scenes))
    {
        if (!context.removed.has(sceneId))
        {
            result[sceneId] = prunedScene(
                scene,
                sceneId,
                parts,
            );
        }
    }

    return result;
}

function moduleWithFlag(current, flag)
{
    const settings = current && Object(current) === current
        ? current
        : {};

    return {
        ...settings,
        [flag.setting]: flag.off,
    };
}

function withFlags(registry, game)
{
    const flags = collect(offFeatures(registry, game), registry.keys.flags);
    const modules = { ...game[registry.keys.modules] };
    for (const flag of flags)
    {
        if (modules[flag.module] !== false)
        {
            modules[flag.module] = moduleWithFlag(modules[flag.module], flag);
        }
    }

    return modules;
}

function withStartMode(
    registry,
    game,
    scenes,
)
{
    const mode = registry.startModes.modes[StartModeId(registry, game)];
    if (!mode?.rewrites)
    {
        return scenes;
    }
    const token = registry.startModes.sceneToken;
    const result = structuredClone(scenes);
    for (const rewrite of mode.rewrites)
    {
        const target = rewrite.to === token
            ? mode.scene
            : rewrite.to;
        if (result[rewrite.scene] && result[target])
        {
            result[rewrite.scene][registry.keys.transitions][rewrite.transition] = target;
        }
    }

    return result;
}

function entryOf(
    registry,
    game,
    scenes,
)
{
    const entryKey = registry.keys.entry;
    if (scenes[game[entryKey]])
    {
        return game[entryKey];
    }
    const mode = registry.startModes.modes[StartModeId(registry, game)];

    return mode?.scene ?? game[entryKey];
}

/**
 * The game file the game boots with: scenes, modules and module settings of the features that
 * are on, and the start mode's transitions. A game file with no switches comes back the same.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @returns {object} The game file the game boots with.
 */
export function EffectiveGame(registry, game)
{
    if (Object.keys(FeatureSwitches(registry, game)).length === 0)
    {
        return game;
    }
    const scenes = withStartMode(
        registry,
        game,
        prunedScenes(registry, game),
    );

    return {
        ...game,
        [registry.keys.modules]: withFlags(registry, game),
        [registry.keys.scenes]: scenes,
        [registry.keys.entry]: entryOf(
            registry,
            game,
            scenes,
        ),
    };
}
