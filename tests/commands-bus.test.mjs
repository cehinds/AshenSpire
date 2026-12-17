// tests/commands-bus.test.mjs - the schema'd command bus (engine/commands, ashen.commands@2).
// The registry, calls and expected values are data in tests/fixtures/commands-bus.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/commands-bus.json' with { type: 'json' };
import commandsConfig from '../engine/commands/commandsConfig.json' with { type: 'json' };
import { CreateBus, Dispatch, EventLog, Redo, Undo } from '../engine/commands/bus.mjs';
import { LoadCommandRegistry } from '../engine/commands/upgrade.js';
import { ConfirmIdsFromArgs } from '../engine/commands/confirmArgs.mjs';
import { SchemaErrors, ResolveRefs } from '../engine/commands/schemaCheck.js';

const NAME = fixture.testName;
const CALLS = fixture.calls;
const COMMANDS = fixture.registry.commands;
const [
    ADD_ID,
    SET_ID,
    READ_ID,
    BROKEN_ID,
] = Object.keys(COMMANDS);
const COUNT = CALLS.count;
const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    fixture.repoRootFromTests,
);

function countOf(state)
{
    return state[COUNT];
}

function withCount(count)
{
    return { [COUNT]: count };
}

const HANDLERS = {
    [COMMANDS[ADD_ID].handler]: (params, state) =>
    {
        const next = withCount(countOf(state) + params.amount);

        return {
            result: next,
            state: next,
        };
    },
    [COMMANDS[SET_ID].handler]: (params, state) =>
    {
        return {
            result: {},
            state: withCount(params.value),
            inverse: {
                id: SET_ID,
                params: {
                    value: countOf(state),
                },
            },
        };
    },
    [COMMANDS[READ_ID].handler]: (params, state) =>
    {
        return {
            result: {
                ...state,
            },
        };
    },
    [COMMANDS[BROKEN_ID].handler]: () =>
    {
        return { result: {} };
    },
};

function makeBus(mode = fixture.modes.test, extra = {})
{
    return CreateBus({
        registry: fixture.registry,
        handlers: HANDLERS,
        state: fixture.initialState,
        mode,
        ...extra,
    });
}

function examplesPass(registry)
{
    for (const entry of Object.values(registry.commands))
    {
        const schema = ResolveRefs(entry.params, registry.defs ?? {});

        for (const example of entry.examples)
        {
            assert.deepEqual(SchemaErrors(schema, example.params), []);
        }
    }
}

test(NAME.unknownId, () =>
{
    const bus = makeBus();
    const outcome = Dispatch(
        bus,
        CALLS.unknownId,
        {},
    );

    assert.equal(outcome.ok, false);
    assert.match(outcome.error, new RegExp(CALLS.unknownId));
    assert.equal(EventLog(bus)[0].ok, false);
});

test(NAME.badParams, () =>
{
    const bus = makeBus();

    for (const params of [CALLS.badAdd, CALLS.missingAdd])
    {
        const outcome = Dispatch(
            bus,
            ADD_ID,
            params,
        );

        assert.equal(outcome.ok, false);
    }
    assert.deepEqual(bus.state, fixture.initialState);
    assert.equal(bus.undoStack.length, 0);
});

test(NAME.refParams, () =>
{
    const bus = makeBus();
    const outcome = Dispatch(
        bus,
        ADD_ID,
        CALLS.add,
    );

    assert.equal(outcome.ok, true);
    assert.equal(countOf(outcome.result), CALLS.afterAdd);
    assert.deepEqual(
        bus.registry.get(ADD_ID).params.properties.amount,
        fixture.registry.defs.amount,
    );
});

test(NAME.snapshotUndo, () =>
{
    const bus = makeBus();

    Dispatch(
        bus,
        ADD_ID,
        CALLS.add,
    );
    assert.equal(Undo(bus).ok, true);
    assert.deepEqual(bus.state, fixture.initialState);
    assert.equal(Redo(bus).ok, true);
    assert.equal(countOf(bus.state), CALLS.afterAdd);
    assert.equal(Redo(bus).ok, false);
});

test(NAME.inverseUndo, () =>
{
    const bus = makeBus();

    Dispatch(
        bus,
        SET_ID,
        CALLS.set,
    );
    assert.equal(countOf(bus.state), CALLS.afterSet);
    assert.equal(Undo(bus).ok, true);
    assert.deepEqual(bus.state, fixture.initialState);
    assert.equal(Redo(bus).ok, true);
    assert.equal(countOf(bus.state), CALLS.afterSet);
    assert.equal(Undo(bus).ok, true);
    assert.deepEqual(bus.state, fixture.initialState);
    assert.equal(Undo(bus).ok, false);
});

test(NAME.noneUndo, () =>
{
    const bus = makeBus();

    Dispatch(
        bus,
        READ_ID,
        {},
    );
    assert.equal(bus.undoStack.length, 0);
    assert.equal(Undo(bus).ok, false);
});

test(NAME.logShape, () =>
{
    const bus = makeBus();

    Dispatch(
        bus,
        ADD_ID,
        CALLS.add,
    );
    Dispatch(
        bus,
        ADD_ID,
        CALLS.badAdd,
    );

    const log = EventLog(bus);

    assert.deepEqual(Object.keys(log[0]).sort(), fixture.logKeys);
    assert.deepEqual(
        log.map((event) =>
        {
            return event.at;
        }),
        [fixture.firstAt, fixture.firstAt + 1],
    );
    assert.equal(log[0].ok, true);
    assert.equal(log[1].ok, false);
    assert.notEqual(log[0].paramsHash, log[1].paramsHash);
});

test(NAME.resultDev, () =>
{
    const checked = Dispatch(
        makeBus(fixture.modes.test),
        BROKEN_ID,
        {},
    );
    const unchecked = Dispatch(
        makeBus(fixture.modes.production),
        BROKEN_ID,
        {},
    );

    assert.equal(checked.ok, false);
    assert.equal(unchecked.ok, true);
});

test(NAME.agentSafe, () =>
{
    const bus = makeBus();
    const agent = { caller: fixture.agent.caller };
    const refused = Dispatch(
        bus,
        SET_ID,
        CALLS.set,
        agent,
    );
    const confirmed = Dispatch(
        bus,
        SET_ID,
        CALLS.set,
        {
            ...agent,
            confirmed: fixture.agent.confirmed,
        },
    );
    const safe = Dispatch(
        bus,
        ADD_ID,
        CALLS.add,
        agent,
    );

    assert.equal(refused.ok, false);
    assert.equal(confirmed.ok, true);
    assert.equal(safe.ok, true);
});

test(NAME.confirmIds, () =>
{
    const bus = makeBus();
    const agent = { caller: fixture.agent.caller };
    const otherConfirmed = Dispatch(
        bus,
        SET_ID,
        CALLS.set,
        {
            ...agent,
            confirmIds: [fixture.agent.otherId],
        },
    );
    const confirmed = Dispatch(
        bus,
        SET_ID,
        CALLS.set,
        {
            ...agent,
            confirmIds: [SET_ID],
        },
    );

    assert.equal(otherConfirmed.ok, false);
    assert.equal(confirmed.ok, true);
});

test(NAME.confirmArgs, () =>
{
    assert.deepEqual(
        ConfirmIdsFromArgs(fixture.confirmArgs.argv),
        fixture.confirmArgs.ids,
    );
});

test(NAME.upgradeV1, () =>
{
    const upgraded = LoadCommandRegistry(fixture.v1Registry);

    assert.equal(upgraded.format, fixture.registry.format);
    assert.deepEqual(upgraded.commands, fixture.v1Expected);
});

test(NAME.v2Schema, () =>
{
    assert.throws(() =>
    {
        LoadCommandRegistry(fixture.badV2);
    });
    assert.doesNotThrow(() =>
    {
        LoadCommandRegistry(fixture.registry);
    });
});

test(NAME.unchangedInput, () =>
{
    const before = structuredClone(fixture.v1Registry);
    const upgraded = LoadCommandRegistry(fixture.v1Registry);

    upgraded.commands[Object.keys(upgraded.commands)[0]].params.type = null;
    assert.deepEqual(fixture.v1Registry, before);
    assert.deepEqual(LoadCommandRegistry(fixture.v1Registry).commands, fixture.v1Expected);
});

test(NAME.examples, () =>
{
    examplesPass(fixture.registry);
});

test(NAME.unhashed, () =>
{
    const hostParams = { amount: HANDLERS[COMMANDS[ADD_ID].handler] };
    const hashing = makeBus();
    const unhashing = makeBus(
        fixture.modes.test,
        { hashParams: false },
    );

    Dispatch(
        hashing,
        READ_ID,
        hostParams,
    );
    Dispatch(
        unhashing,
        ADD_ID,
        CALLS.add,
    );
    assert.equal(EventLog(hashing)[0].paramsHash, commandsConfig.unhashedParams);
    assert.equal(EventLog(unhashing)[0].paramsHash, commandsConfig.unhashedParams);
});

test(NAME.logLimit, () =>
{
    const settings = fixture.logLimit;
    const bus = makeBus(
        fixture.modes.test,
        { logLimit: settings.limit },
    );

    for (let call = 0; call < settings.calls; call += 1)
    {
        Dispatch(
            bus,
            READ_ID,
            {},
        );
    }

    const log = EventLog(bus);

    assert.equal(log.length, settings.limit);
    assert.equal(log[0].at, settings.firstKeptAt);
});

test(NAME.shipped, () =>
{
    for (const path of fixture.shippedRegistries)
    {
        const registry = JSON.parse(readFileSync(join(ROOT, path), fixture.fileEncoding));
        const loaded = LoadCommandRegistry(registry);

        assert.equal(
            registry.format,
            loaded.format,
            path,
        );
        examplesPass(loaded);
    }
});
