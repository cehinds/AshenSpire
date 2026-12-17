// The headless host: runs a script of commands, actions, ticks and checks on a game, no browser.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import config from './hostConfig.json' with { type: 'json' };
import scriptSchema from '../contracts/script.schema.json' with { type: 'json' };
import { CreateBus, Dispatch, EventLog } from '../commands/bus.mjs';
import { CommandMessage, SchemaErrors } from '../commands/schemaCheck.js';
import { JsonEqual } from '../runtime/jsonEqual.js';
import { HashState } from '../runtime/stateHash.js';
import { ReadPath } from '../runtime/statePaths.js';

const MESSAGES = config.messages;
const TOKENS = config.tokens;
const REPO_ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromHost,
);

function fill(template, values)
{
    const holes = Object.entries(values).map(([name, value]) =>
    {
        return [TOKENS[name], value];
    });

    return CommandMessage(
        template,
        Object.fromEntries(holes),
    );
}

function readJson(path)
{
    return JSON.parse(readFileSync(
        path,
        config.fileEncoding,
    ));
}

function readManifest(gameId, folder)
{
    const manifestPath = join(
        folder,
        config.gameFile,
    );

    if (!existsSync(manifestPath))
    {
        throw new Error(fill(
            MESSAGES.unknownGame,
            { game: gameId },
        ));
    }

    return readJson(manifestPath);
}

function headlessSection(gameId, manifest)
{
    const headless = manifest.host?.headless;

    if (!headless)
    {
        throw new Error(fill(
            MESSAGES.noHeadlessHost,
            { game: gameId },
        ));
    }

    return headless;
}

function importHandlers(folder, headless)
{
    const handlerUrl = pathToFileURL(resolve(
        folder,
        headless.handlers,
    ));

    return import(handlerUrl.href);
}

function okOutcome()
{
    return {
        ok: true,
    };
}

function failedOutcome(error)
{
    return {
        ok: false,
        error,
    };
}

// The engine refuses an illegal move by throwing; the run records it as the step's failure.
function dispatchStep(
    run,
    commandId,
    params,
)
{
    try
    {
        const outcome = Dispatch(
            run.bus,
            commandId,
            params,
            {
                caller: config.caller,
                confirmed: run.confirm.includes(commandId),
            },
        );

        return outcome.ok
            ? okOutcome()
            : failedOutcome(outcome.error);
    }
    catch (error)
    {
        return failedOutcome(error.message);
    }
}

const STEP_RUNNERS = {
    command: (run, step) =>
    {
        return dispatchStep(
            run,
            step.command,
            step.params ?? {},
        );
    },
    action: (run, step) =>
    {
        return failedOutcome(fill(
            MESSAGES.actionNeedsInputMap,
            { action: step.action },
        ));
    },
    tick: (run, step) =>
    {
        const tickCommand = run.game.headless.tickCommand;

        if (!tickCommand)
        {
            return failedOutcome(fill(
                MESSAGES.noTickCommand,
                { game: run.game.id },
            ));
        }

        return dispatchStep(
            run,
            tickCommand,
            {
                [config.tickParam]: step.tick,
            },
        );
    },
    expect: (run, step) =>
    {
        const actual = ReadPath(
            run.bus.state,
            step.expect.path,
        );

        if (JsonEqual(actual, step.expect.equals))
        {
            return okOutcome();
        }

        return failedOutcome(fill(
            MESSAGES.expectMismatch,
            {
                path: step.expect.path,
                actual: JSON.stringify(actual),
                expected: JSON.stringify(step.expect.equals),
            },
        ));
    },
};

function runStep(run, step)
{
    const kind = Object.keys(STEP_RUNNERS).find((stepKind) =>
    {
        return stepKind in step;
    });

    return STEP_RUNNERS[kind](
        run,
        step,
    );
}

function scriptFailures(gameId, script)
{
    const schemaFailures = SchemaErrors(scriptSchema, script).map((error) =>
    {
        return fill(
            MESSAGES.invalidScript,
            { error },
        );
    });

    if (schemaFailures.length > 0 || script.game === gameId)
    {
        return schemaFailures;
    }

    return [fill(
        MESSAGES.gameMismatch,
        { game: script.game },
    )];
}

function unrunResult(failures)
{
    return {
        state: null,
        events: [],
        hash: null,
        failures,
    };
}

function stepFailures(run, steps)
{
    for (const [stepIndex, step] of steps.entries())
    {
        const outcome = runStep(
            run,
            step,
        );

        if (!outcome.ok)
        {
            return [fill(
                MESSAGES.stepFailed,
                {
                    step: stepIndex,
                    error: outcome.error,
                },
            )];
        }
    }

    return [];
}

/**
 * Loads a game's manifest, headless command registry and handler module.
 * @param {string} gameId Folder under games/.
 * @returns {Promise<object>} The build: id, folder, manifest, headless section, registry, handlers.
 */
export async function LoadGameBuild(gameId)
{
    const folder = join(
        REPO_ROOT,
        config.gamesRoot,
        gameId,
    );
    const manifest = readManifest(
        gameId,
        folder,
    );
    const headless = headlessSection(
        gameId,
        manifest,
    );

    return {
        id: gameId,
        folder,
        manifest,
        headless,
        registry: readJson(resolve(
            folder,
            headless.commands,
        )),
        handlerModule: await importHandlers(
            folder,
            headless,
        ),
    };
}

/**
 * Makes a command bus over a game's headless handlers.
 * @param {object} game A build from LoadGameBuild.
 * @param {number} seed The run seed.
 * @returns {object} The bus; its state is the game's JSON host state.
 */
export function CreateGameBus(game, seed)
{
    const createHandlers = game.handlerModule[config.handlerFactory];

    if (typeof createHandlers !== config.functionType)
    {
        throw new Error(fill(
            MESSAGES.noHandlerFactory,
            { game: game.id },
        ));
    }

    const host = createHandlers({ seed });

    return CreateBus({
        registry: game.registry,
        handlers: host.handlers,
        state: host.state,
        mode: config.busMode,
    });
}

/**
 * Runs a script against a game with no browser; the first failing step stops the run.
 * @param {string} gameId Folder under games/.
 * @param {object} script Parsed script (engine/contracts/script.schema.json).
 * @param {object} [options] seed (overrides the script's) and confirm (command ids to confirm).
 * @returns {Promise<{ state: object, events: object[], hash: string, failures: string[] }>} Result.
 */
export async function RunScript(
    gameId,
    script,
    options = {},
)
{
    const invalid = scriptFailures(
        gameId,
        script,
    );

    if (invalid.length > 0)
    {
        return unrunResult(invalid);
    }

    const game = await LoadGameBuild(gameId);
    const bus = CreateGameBus(
        game,
        options.seed ?? script.seed ?? config.defaultSeed,
    );
    const failures = stepFailures(
        {
            game,
            bus,
            confirm: options.confirm ?? [],
        },
        script.steps,
    );

    return {
        state: bus.state,
        events: EventLog(bus),
        hash: HashState(bus.state),
        failures,
    };
}
