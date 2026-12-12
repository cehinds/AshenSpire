// The command bus: one place every command runs. It checks params against the command's schema,
// checks results in dev and test, keeps the undo and redo stacks and logs every call.
import config from './commandsConfig.json' with { type: 'json' };
import schemaV2 from '../contracts/commands.v2.schema.json' with { type: 'json' };
import { HashState } from '../runtime/stateHash.js';
import { CommandMessage, ResolveRefs, SchemaErrors } from './schemaCheck.js';
import { SystemCommandEntries, SystemHandlers } from './systemCommands.js';
import { LoadCommandRegistry } from './upgrade.js';

const MESSAGES = config.messages;
const TOKENS = config.tokens;
const UNDO = config.undo;
const ENTRY_SCHEMA = schemaV2.properties.commands.additionalProperties;

function failure(error)
{
    return {
        ok: false,
        error,
    };
}

function idMessage(template, commandId)
{
    return CommandMessage(
        template,
        { [TOKENS.id]: commandId },
    );
}

// Host objects (a live combat, a function) cannot be hashed; such calls are not replayable.
function paramsHash(bus, params)
{
    if (!bus.hashesParams)
    {
        return config.unhashedParams;
    }

    try
    {
        return HashState(params ?? {});
    }
    catch
    {
        return config.unhashedParams;
    }
}

function recordEvent(
    bus,
    commandId,
    params,
    ok,
)
{
    bus.log.push({
        id: commandId,
        paramsHash: paramsHash(
            bus,
            params,
        ),
        ok,
        at: bus.sequence,
    });
    bus.sequence += 1;

    if (bus.logLimit > 0 && bus.log.length > bus.logLimit)
    {
        bus.log.shift();
    }
}

// A headless run confirms by id (--confirm <id>), so one flag never unlocks every command.
function isConfirmed(definition, options)
{
    const confirmIds = options.confirmIds ?? [];

    return options.confirmed === true || confirmIds.includes(definition.id);
}

function checkConfirmation(definition, options)
{
    const isAgent = options.caller === config.callers.agent;

    if (!isAgent || definition.agentSafe || isConfirmed(definition, options))
    {
        return null;
    }

    return idMessage(
        MESSAGES.needsConfirmation,
        definition.id,
    );
}

function checkOutcome(
    bus,
    definition,
    outcome,
)
{
    const checksResult = config.resultCheckModes.includes(bus.mode);

    if (checksResult && SchemaErrors(definition.result, outcome.result).length > 0)
    {
        return idMessage(
            MESSAGES.badResult,
            definition.id,
        );
    }

    if (definition.undo === UNDO.inverse && !outcome.inverse)
    {
        return idMessage(
            MESSAGES.noInverse,
            definition.id,
        );
    }

    return null;
}

function undoRecord(
    definition,
    params,
    before,
    outcome,
)
{
    return {
        undo: definition.undo,
        commandId: definition.id,
        params,
        before,
        inverse: outcome.inverse,
    };
}

// Runs a handler and commits its state; returns the undo record, or an error.
function run(
    bus,
    definition,
    params,
)
{
    const before = bus.state;
    const outcome = bus.handlers[definition.handler](
        params,
        before,
    ) ?? {};
    const outcomeError = checkOutcome(
        bus,
        definition,
        outcome,
    );

    if (outcomeError)
    {
        return { error: outcomeError };
    }

    if (Object.hasOwn(outcome, config.outcomeStateKey))
    {
        bus.state = outcome.state;
    }

    return {
        result: outcome.result,
        record: undoRecord(
            definition,
            params,
            before,
            outcome,
        ),
    };
}

function refusal(
    bus,
    commandId,
    params,
    options,
)
{
    const definition = bus.registry.get(commandId);

    if (!definition)
    {
        return idMessage(
            MESSAGES.unknownCommand,
            commandId,
        );
    }

    const paramErrors = SchemaErrors(definition.params, params);

    if (paramErrors.length > 0)
    {
        return paramErrors.join(config.messageSeparator);
    }

    return checkConfirmation(definition, options);
}

function runLogged(
    bus,
    commandId,
    params,
)
{
    const ran = run(
        bus,
        bus.registry.get(commandId),
        params,
    );

    recordEvent(
        bus,
        commandId,
        params,
        !ran.error,
    );

    return ran;
}

// Refuses, or runs and logs, one call; a refused call is logged too.
function runChecked(
    bus,
    commandId,
    params,
    options,
)
{
    const refused = refusal(
        bus,
        commandId,
        params,
        options,
    );

    if (!refused)
    {
        return runLogged(
            bus,
            commandId,
            params,
        );
    }

    recordEvent(
        bus,
        commandId,
        params,
        false,
    );

    return { error: refused };
}

function restoreSnapshot(
    bus,
    state,
    eventId,
)
{
    bus.state = state;
    recordEvent(
        bus,
        eventId,
        {},
        true,
    );
}

function stepBack(bus, record)
{
    if (record.undo === UNDO.snapshot)
    {
        const after = bus.state;

        restoreSnapshot(
            bus,
            record.before,
            config.events.undo,
        );

        return {
            ...record,
            after,
        };
    }

    const ran = runChecked(
        bus,
        record.inverse.id,
        record.inverse.params,
        {},
    );

    return ran.error
        ? null
        : record;
}

function stepForward(bus, record)
{
    if (record.undo === UNDO.snapshot)
    {
        restoreSnapshot(
            bus,
            record.after,
            config.events.redo,
        );

        return record;
    }

    const ran = runChecked(
        bus,
        record.commandId,
        record.params,
        {},
    );

    return ran.error
        ? null
        : ran.record;
}

function registerAll(bus, entries)
{
    for (const [commandId, entry] of entries)
    {
        Register(
            bus,
            commandId,
            entry,
        );
    }
}

/**
 * Makes a bus from a command registry and the handlers its entries name; every bus also has
 * the built-in system commands (systemCommands.json).
 * @param {object} options registry (v1 or v2), handlers, state, queries, mode, hashParams and
 * logLimit.
 * @returns {object} The bus; Dispatch, Undo and Redo change it in place.
 */
export function CreateBus(options)
{
    const bus = {
        registry: new Map(),
        defs: {},
        handlers: {},
        state: options.state,
        queries: structuredClone(options.queries ?? []),
        mode: options.mode ?? config.defaultMode,
        undoStack: [],
        redoStack: [],
        log: [],
        sequence: config.firstSequence,
        hashesParams: options.hashParams ?? true,
        logLimit: options.logLimit ?? config.unlimitedLog,
    };

    bus.handlers = {
        ...options.handlers,
        ...SystemHandlers(bus),
    };
    registerAll(bus, SystemCommandEntries());

    if (!options.registry)
    {
        return bus;
    }

    const registry = LoadCommandRegistry(options.registry);

    bus.defs = registry.defs ?? {};
    registerAll(bus, Object.entries(registry.commands));

    return bus;
}

/**
 * Adds one ashen.commands@2 entry to a bus.
 * @param {object} bus The bus.
 * @param {string} commandId The command id.
 * @param {object} entry The v2 entry.
 * @returns {object} The stored definition, its schemas without references.
 */
export function Register(
    bus,
    commandId,
    entry,
)
{
    const entryErrors = SchemaErrors(ENTRY_SCHEMA, entry);

    if (entryErrors.length > 0)
    {
        throw new Error(entryErrors.join(config.messageSeparator));
    }

    if (bus.registry.has(commandId))
    {
        throw new Error(idMessage(MESSAGES.duplicateCommand, commandId));
    }

    if (typeof bus.handlers[entry.handler] !== config.jsTypes.function)
    {
        throw new Error(CommandMessage(
            MESSAGES.unknownHandler,
            {
                [TOKENS.id]: commandId,
                [TOKENS.handler]: entry.handler,
            },
        ));
    }

    const definition = {
        ...structuredClone(entry),
        id: commandId,
        params: ResolveRefs(entry.params, bus.defs),
        result: ResolveRefs(entry.result, bus.defs),
    };

    bus.registry.set(commandId, definition);

    return definition;
}

/**
 * Runs one registered command and records it.
 * @param {object} bus The bus.
 * @param {string} commandId Registered id.
 * @param {object} params Command params.
 * @param {object} [options] caller (host or agent), confirmed, and confirmIds (ids confirmed).
 * @returns {{ ok: boolean, result?: *, error?: string }} Outcome.
 */
export function Dispatch(
    bus,
    commandId,
    params,
    options = {},
)
{
    const ran = runChecked(
        bus,
        commandId,
        params,
        options,
    );

    if (ran.error)
    {
        return failure(ran.error);
    }

    if (ran.record.undo !== UNDO.none)
    {
        bus.undoStack.push(ran.record);
        bus.redoStack = [];
    }

    return {
        ok: true,
        result: ran.result,
    };
}

/**
 * Undoes the last undoable command.
 * @param {object} bus The bus.
 * @returns {{ ok: boolean, error?: string }} Outcome.
 */
export function Undo(bus)
{
    const record = bus.undoStack.pop();

    if (!record)
    {
        return failure(MESSAGES.nothingToUndo);
    }

    const undone = stepBack(bus, record);

    if (!undone)
    {
        bus.undoStack.push(record);

        return failure(idMessage(MESSAGES.undoFailed, record.commandId));
    }

    bus.redoStack.push(undone);

    return { ok: true };
}

/**
 * Runs the last undone command again.
 * @param {object} bus The bus.
 * @returns {{ ok: boolean, error?: string }} Outcome.
 */
export function Redo(bus)
{
    const record = bus.redoStack.pop();

    if (!record)
    {
        return failure(MESSAGES.nothingToRedo);
    }

    const redone = stepForward(bus, record);

    if (!redone)
    {
        bus.redoStack.push(record);

        return failure(idMessage(MESSAGES.redoFailed, record.commandId));
    }

    bus.undoStack.push(redone);

    return { ok: true };
}

/**
 * The calls the bus has run, oldest first.
 * @param {object} bus The bus.
 * @returns {{ id: string, paramsHash: string, ok: boolean, at: number }[]} A copy of the log.
 */
export function EventLog(bus)
{
    return bus.log.map((event) =>
    {
        return { ...event };
    });
}
