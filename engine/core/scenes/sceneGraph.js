// The scene graph of a game file: checks its links and answers where a transition goes.
import config from './scenes.json' with { type: 'json' };

const MESSAGES = config.messages;
const TOKENS = config.tokens;
const LIST_NAMES = Object.entries(config.commandLists)
    .filter(([role]) =>
    {
        return !role.startsWith(config.notePrefix);
    })
    .map(([, list]) =>
    {
        return list;
    });

function isRecord(value)
{
    return value !== null
        && typeof value === config.typeName.object
        && !Array.isArray(value);
}

function isFilledString(value)
{
    return typeof value === config.typeName.string && value.length > 0;
}

function isCommandStep(step)
{
    const params = step?.with;

    return isRecord(step)
        && isFilledString(step.command)
        && (params === undefined || isRecord(params));
}

function isNoteKey(key)
{
    return key.startsWith(config.notePrefix);
}

function transitionErrors(
    scenes,
    sceneId,
    scene,
)
{
    if (!isRecord(scene.transitions))
    {
        return [SceneMessage(MESSAGES.noTransitions, { scene: sceneId })];
    }

    return Object.entries(scene.transitions)
        .filter(([name, target]) =>
        {
            return !isNoteKey(name) && !Object.hasOwn(scenes, target);
        })
        .map(([name, target]) =>
        {
            return SceneMessage(MESSAGES.badTarget, {
                scene: sceneId,
                transition: name,
                target,
            });
        });
}

function commandListErrors(sceneId, scene)
{
    return LIST_NAMES
        .filter((list) =>
        {
            const steps = scene[list];

            return steps !== undefined
                && !(Array.isArray(steps) && steps.every(isCommandStep));
        })
        .map((list) =>
        {
            return SceneMessage(MESSAGES.badCommandList, {
                scene: sceneId,
                list,
            });
        });
}

function moduleErrors(sceneId, scene)
{
    const modules = scene.modules;
    const sound = modules === undefined
        || (Array.isArray(modules) && modules.every(isFilledString));

    return sound
        ? []
        : [SceneMessage(MESSAGES.badModules, { scene: sceneId })];
}

function sceneErrors(scenes, sceneId)
{
    const scene = scenes[sceneId];

    if (!isRecord(scene) || !isFilledString(scene.view))
    {
        return [SceneMessage(MESSAGES.noView, { scene: sceneId })];
    }

    return [
        ...transitionErrors(
            scenes,
            sceneId,
            scene,
        ),
        ...moduleErrors(sceneId, scene),
        ...commandListErrors(sceneId, scene),
    ];
}

/**
 * Fills a scene message template.
 * @param {string} template Message with {token} placeholders.
 * @param {object} values Token name to value.
 * @returns {string} The filled message.
 */
export function SceneMessage(template, values)
{
    return Object.entries(values).reduce((message, [token, value]) =>
    {
        return message.replaceAll(
            TOKENS[token],
            String(value),
        );
    }, template);
}

/**
 * Lists what is wrong with a game file's entry and scenes; an empty list means the graph is sound.
 * @param {object} game The game file (games/<id>/game.json).
 * @returns {string[]} One message per problem.
 */
export function SceneGraphErrors(game)
{
    const scenes = game?.scenes;

    if (!isRecord(scenes))
    {
        return [MESSAGES.noScenes];
    }

    const entryErrors = Object.hasOwn(scenes, game.entry)
        ? []
        : [SceneMessage(MESSAGES.noEntry, { scene: game.entry })];
    const sceneIds = Object.keys(scenes).filter((sceneId) =>
    {
        return !isNoteKey(sceneId);
    });

    return [
        ...entryErrors,
        ...sceneIds.flatMap((sceneId) =>
        {
            return sceneErrors(scenes, sceneId);
        }),
    ];
}

/**
 * Reads a scene of the game file.
 * @param {object} game The game file.
 * @param {string} sceneId The scene id.
 * @returns {object} The scene; an unknown id throws.
 */
export function SceneOf(game, sceneId)
{
    if (!Object.hasOwn(game.scenes, sceneId) || isNoteKey(sceneId))
    {
        throw new Error(SceneMessage(MESSAGES.unknownScene, { scene: sceneId }));
    }

    return game.scenes[sceneId];
}

/**
 * Finds the scene a named transition of a scene goes to.
 * @param {object} game The game file.
 * @param {string} sceneId The scene the transition starts from.
 * @param {string} transition The transition name.
 * @returns {string} The target scene id; an unknown transition throws.
 */
export function TransitionTarget(
    game,
    sceneId,
    transition,
)
{
    const transitions = SceneOf(game, sceneId).transitions;

    if (!Object.hasOwn(transitions, transition) || isNoteKey(transition))
    {
        throw new Error(SceneMessage(MESSAGES.unknownTransition, {
            scene: sceneId,
            transition,
        }));
    }

    return transitions[transition];
}

/**
 * The command lists a scene holds, by role.
 * @param {object} scene A scene of the game file.
 * @returns {{enter: object[], exit: object[]}} The commands to run on enter and on exit.
 */
export function SceneCommandLists(scene)
{
    return {
        enter: scene[config.commandLists.enter] ?? [],
        exit: scene[config.commandLists.exit] ?? [],
    };
}
