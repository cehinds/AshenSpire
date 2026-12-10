// Scene commands: scene.go, scene.push and scene.pop over the core scene ops (engine/core/scenes).
import config from './scenes.json' with { type: 'json' };
import { CoreOps } from '../../runtime/coreOps.js';
import { SceneCommandLists, SceneMessage, SceneOf, TransitionTarget } from './sceneGraph.js';

const MESSAGES = config.messages;
const TARGET_OF = {
    [config.targets.transition]: (
        game,
        state,
        params,
    ) =>
    {
        return TransitionTarget(
            game,
            state.scene.id,
            params[config.transitionParam],
        );
    },
    [config.targets.entry]: (game) =>
    {
        return game.entry;
    },
    [config.targets.op]: () =>
    {
        return undefined;
    },
};

function applyOp(
    state,
    op,
    target,
)
{
    return CoreOps[op](
        state,
        { [config.sceneParam]: target },
        { op },
    );
}

function commandListsAt(game, state)
{
    return SceneCommandLists(SceneOf(game, state.scene.id));
}

function runStep(
    context,
    state,
    stepName,
    params,
)
{
    const game = context.game;
    const rule = config.steps[stepName];
    const target = TARGET_OF[rule.to](
        game,
        state,
        params,
    );
    const moved = applyOp(
        state,
        rule.op,
        target,
    );

    const exits = rule.runsExit
        ? commandListsAt(game, state).exit
        : [];
    const arrived = exits.length === 0
        ? moved
        : applyOp(
            context.runList(state, exits),
            rule.op,
            target,
        );

    const enters = rule.runsEnter
        ? commandListsAt(game, arrived).enter
        : [];

    return context.runList(arrived, enters);
}

function isSceneCommand(name)
{
    return Object.hasOwn(config.commands, name) && !name.startsWith(config.notePrefix);
}

function runCommand(
    context,
    state,
    command,
)
{
    const name = command.command;
    const params = command.with ?? {};

    if (isSceneCommand(name))
    {
        return runStep(
            context,
            state,
            config.commands[name],
            params,
        );
    }

    if (!context.dispatch)
    {
        throw new Error(SceneMessage(MESSAGES.unknownCommand, { command: name }));
    }

    return context.dispatch(
        state,
        name,
        params,
    );
}

function runContext(game, dispatch)
{
    const context = {
        game,
        dispatch,
    };

    context.runList = (state, commands) =>
    {
        return commands.reduce((current, command) =>
        {
            return runCommand(
                context,
                current,
                command,
            );
        }, state);
    };

    return context;
}

/**
 * Builds the scene command runner of a game.
 * @param {object} game The game file, with entry and scenes (engine/contracts/game.schema.json).
 * @param {Function} [dispatch] (state, command, params) => state, for the other commands that
 *     onEnter and onExit list.
 * @returns {{Start: Function, Run: Function, IsSceneCommand: Function}} Start(state) enters the
 *     entry scene; Run(state, command, params) runs one command; both return a new state.
 */
export function SceneCommands(game, dispatch = null)
{
    const context = runContext(game, dispatch);

    return {
        Start: (state) =>
        {
            return runStep(
                context,
                state,
                config.startStep,
                {},
            );
        },
        Run: (
            state,
            command,
            params = {},
        ) =>
        {
            return runCommand(
                context,
                state,
                {
                    command,
                    with: params,
                },
            );
        },
        IsSceneCommand: isSceneCommand,
    };
}
