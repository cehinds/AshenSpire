// tests/commands-system.test.mjs - the bus's built-in system commands and the bus edges
// (engine/commands). The calls and expected values are data in tests/fixtures/commands-system.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/commands-system.json' with { type: 'json' };
import commandsConfig from '../engine/commands/commandsConfig.json' with { type: 'json' };
import systemRegistry from '../engine/commands/systemCommands.json' with { type: 'json' };
import schemaV2 from '../engine/contracts/commands.v2.schema.json' with { type: 'json' };
import { CreateBus, Dispatch, Redo, Register, Undo } from '../engine/commands/bus.mjs';
import { MechanicQueries } from '../engine/commands/systemCommands.js';
import { LoadCommandRegistry } from '../engine/commands/upgrade.js';
import { ResolveRefs, SchemaErrors } from '../engine/commands/schemaCheck.js';

const NAME = fixture.testName;
const HANDLER = commandsConfig.system.handlers;
const SYSTEM_IDS = Object.keys(systemRegistry.commands);
const EDGE_IDS = Object.keys(fixture.registry.commands);
const [
    NO_INVERSE_ID,
    BAD_INVERSE_ID,
    FLAKY_ID,
    NOOP_ID,
] = EDGE_IDS;
const ENTRY_SCHEMA = schemaV2.properties.commands.additionalProperties;
const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    fixture.repoRootFromTests,
);

function commandOf(handlerName)
{
    return SYSTEM_IDS.find((commandId) =>
    {
        return systemRegistry.commands[commandId].handler === handlerName;
    });
}

const LIST_COMMANDS = commandOf(HANDLER.listCommands);
const DESCRIBE = commandOf(HANDLER.describe);
const LIST_QUERIES = commandOf(HANDLER.listQueries);
const GET_STATE = commandOf(HANDLER.getState);

function edgeHandlers()
{
    let flakyCalls = 0;
    const commands = fixture.registry.commands;

    return {
        [commands[NO_INVERSE_ID].handler]: () =>
        {
            return { result: {} };
        },
        [commands[BAD_INVERSE_ID].handler]: () =>
        {
            return {
                result: {},
                inverse: {
                    id: fixture.unknownId,
                    params: {},
                },
            };
        },
        [commands[FLAKY_ID].handler]: () =>
        {
            flakyCalls += 1;

            return flakyCalls > 1
                ? { result: {} }
                : {
                    result: {},
                    inverse: {
                        id: NOOP_ID,
                        params: {},
                    },
                };
        },
        [commands[NOOP_ID].handler]: () =>
        {
            return { result: {} };
        },
    };
}

function makeBus(extra = {})
{
    return CreateBus({
        registry: fixture.registry,
        handlers: edgeHandlers(),
        state: fixture.state,
        queries: fixture.queries,
        mode: commandsConfig.resultCheckModes[0],
        ...extra,
    });
}

function call(
    bus,
    commandId,
    params = {},
    options = {},
)
{
    const outcome = Dispatch(
        bus,
        commandId,
        params,
        options,
    );

    assert.equal(
        outcome.ok,
        true,
        outcome.error,
    );

    return outcome.result;
}

function readMechanicInterfaces()
{
    const directory = join(ROOT, fixture.mechanicsDir);

    return Object.fromEntries(
        readdirSync(directory)
            .map((mechanicId) =>
            {
                return [
                    mechanicId,
                    join(
                        directory,
                        mechanicId,
                        fixture.interfaceFile,
                    ),
                ];
            })
            .filter(([, file]) =>
            {
                return existsSync(file);
            })
            .map(([mechanicId, file]) =>
            {
                return [
                    mechanicId,
                    JSON.parse(readFileSync(file, fixture.fileEncoding)),
                ];
            }),
    );
}

test(NAME.builtIn, () =>
{
    const bus = CreateBus({});

    assert.deepEqual([...bus.registry.keys()], SYSTEM_IDS);
});

test(NAME.listCommands, () =>
{
    const bus = makeBus();
    const listed = call(bus, LIST_COMMANDS);

    assert.deepEqual(
        listed.map((summary) =>
        {
            return summary.id;
        }),
        [...bus.registry.keys()],
    );
    for (const summary of listed)
    {
        const definition = bus.registry.get(summary.id);

        assert.deepEqual(summary, {
            id: summary.id,
            scope: definition.scope,
            description: definition.description,
            agentSafe: definition.agentSafe,
        });
    }
});

test(NAME.describe, () =>
{
    const bus = makeBus();

    for (const commandId of EDGE_IDS)
    {
        const entry = call(
            bus,
            DESCRIBE,
            { id: commandId },
        );

        assert.deepEqual(SchemaErrors(ENTRY_SCHEMA, entry), []);
        assert.deepEqual(entry, fixture.registry.commands[commandId]);
    }
    assert.equal(
        call(
            bus,
            DESCRIBE,
            { id: fixture.unknownId },
        ),
        commandsConfig.system.missingValue,
    );
});

test(NAME.listQueries, () =>
{
    const bus = makeBus();
    const listed = call(bus, LIST_QUERIES);

    assert.deepEqual(listed, fixture.queries);
    listed.pop();
    assert.deepEqual(call(bus, LIST_QUERIES), fixture.queries);
    assert.deepEqual(call(CreateBus({}), LIST_QUERIES), []);
});

test(NAME.mechanicQueries, () =>
{
    const interfaces = readMechanicInterfaces();
    const queries = MechanicQueries(interfaces);
    const declared = Object.values(interfaces).flatMap((mechanicInterface) =>
    {
        return Object.keys(mechanicInterface.queries ?? {});
    });

    assert.ok(queries.length > 0);
    assert.equal(queries.length, declared.length);
    assert.deepEqual(call(makeBus({ queries }), LIST_QUERIES), queries);
});

test(NAME.getState, () =>
{
    const bus = makeBus();
    const fromString = call(
        bus,
        GET_STATE,
        { path: fixture.stringPath },
    );
    const fromKeys = call(
        bus,
        GET_STATE,
        { path: fixture.keyPath },
    );

    assert.deepEqual(fromString, fixture.state.globals.grid);
    assert.deepEqual(fromKeys, fixture.state.entities.player);
    assert.notEqual(fromString, bus.state.globals.grid);
    assert.equal(
        call(
            bus,
            GET_STATE,
            { path: fixture.missingPath },
        ),
        commandsConfig.system.missingValue,
    );
    assert.equal(
        Dispatch(
            bus,
            GET_STATE,
            {},
        ).ok,
        false,
    );
});

test(NAME.hostState, () =>
{
    const host = () =>
    {
        return null;
    };
    const bus = makeBus({
        state: {
            [fixture.hostPath]: host,
        },
    });

    assert.equal(
        call(
            bus,
            GET_STATE,
            { path: fixture.hostPath },
        ),
        host,
    );
});

test(NAME.agentSafe, () =>
{
    const bus = makeBus();

    for (const commandId of SYSTEM_IDS)
    {
        const example = systemRegistry.commands[commandId].examples[0];

        call(
            bus,
            commandId,
            example.params,
            fixture.agentCaller,
        );
    }
});

test(NAME.examples, () =>
{
    const loaded = LoadCommandRegistry(systemRegistry);

    for (const entry of Object.values(loaded.commands))
    {
        const schema = ResolveRefs(entry.params, loaded.defs);

        for (const example of entry.examples)
        {
            assert.deepEqual(SchemaErrors(schema, example.params), []);
        }
    }
});

test(NAME.noInverse, () =>
{
    const bus = makeBus();

    assert.equal(
        Dispatch(
            bus,
            NO_INVERSE_ID,
            {},
        ).ok,
        false,
    );
    assert.equal(bus.undoStack.length, 0);
});

test(NAME.undoFailed, () =>
{
    const bus = makeBus();

    call(bus, BAD_INVERSE_ID);
    assert.equal(Undo(bus).ok, false);
    assert.equal(bus.undoStack.length, 1);
});

test(NAME.redoFailed, () =>
{
    const bus = makeBus();

    call(bus, FLAKY_ID);
    assert.equal(Undo(bus).ok, true);
    assert.equal(Redo(bus).ok, false);
    assert.equal(bus.redoStack.length, 1);
});

test(NAME.registerErrors, () =>
{
    const bus = makeBus();
    const entry = fixture.registry.commands[NOOP_ID];

    assert.throws(() =>
    {
        Register(
            bus,
            fixture.unknownId,
            fixture.badEntry,
        );
    });
    assert.throws(() =>
    {
        Register(
            bus,
            NOOP_ID,
            entry,
        );
    });
    assert.throws(() =>
    {
        Register(
            bus,
            fixture.unknownId,
            {
                ...entry,
                handler: fixture.unknownHandler,
            },
        );
    });
});

test(NAME.refErrors, () =>
{
    assert.throws(() =>
    {
        ResolveRefs(fixture.cyclicSchema, fixture.cyclicDefs);
    });
    assert.throws(() =>
    {
        ResolveRefs(fixture.unknownRefSchema, {});
    });
});

test(NAME.unknownFormat, () =>
{
    assert.throws(() =>
    {
        LoadCommandRegistry({
            ...fixture.registry,
            format: fixture.unknownFormat,
        });
    });
});
