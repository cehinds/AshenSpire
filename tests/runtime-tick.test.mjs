// tests/runtime-tick.test.mjs - the fixed-step clock and timer queue (SPEC.md sections 3 and 9).
// The probe mechanic, settings and stored hash are tests/fixtures/runtime-tick.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/runtime-tick.json' with { type: 'json' };
import { validateGameSchema } from '../engine/kernel/gameConfig.js';
import { createRuntime } from '../engine/runtime/interpreter.mjs';
import { HashState } from '../engine/runtime/stateHash.js';
import { ReadPath } from '../engine/runtime/statePaths.js';

const NAME = fixture.testName;
const RUN = fixture.determinism;
const ERRORS = fixture.errors;
const REPO_ROOT = fileURLToPath(new URL(fixture.repoRootFromTests, import.meta.url));

function probeRuntime(settings, probe = fixture)
{
    return createRuntime({
        ...settings,
        mechanics: new Map([[probe.slug, probe.mechanic]]),
    });
}

function serviceOf(probe)
{
    return {
        mechanic: probe.slug,
        ...probe.mechanic.service,
    };
}

function failsWith(fragment)
{
    return (error) =>
    {
        return error.message.includes(fragment);
    };
}

function deepFreeze(value)
{
    if (value !== null && typeof value === typeof fixture)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function startedState(runtime)
{
    return runtime.command(
        fixture.start,
        fixture.startCommand,
    ).state;
}

function dice(state)
{
    return ReadPath(state, fixture.dicePath);
}

function eventNames(events)
{
    return events.map((event) =>
    {
        return event.name;
    });
}

function runWithInputs(runtime)
{
    let state = startedState(runtime);

    for (let done = 0; done < RUN.steps; done += RUN.inputEvery)
    {
        state = runtime.tick(state, RUN.inputEvery).state;
        state = runtime.command(state, fixture.boostCommand).state;
    }

    return state;
}

function runInChunks(runtime, state)
{
    let current = state;

    for (let done = 0; done < RUN.steps; done += RUN.chunkSteps)
    {
        current = runtime.tick(current, RUN.chunkSteps).state;
    }

    return current;
}

test(NAME.advances, () =>
{
    const runtime = probeRuntime(fixture.runtime);
    const result = runtime.tick(startedState(runtime), fixture.advanceSteps);

    assert.deepEqual(result.state[fixture.timeField], {
        tick: fixture.advanceSteps,
        dtMs: fixture.runtime.dtMs,
    });
});

test(NAME.handlers, () =>
{
    const runtime = probeRuntime(fixture.runtime);
    const before = runtime.tick(startedState(runtime), fixture.firstDueStep - 1).state;
    const after = runtime.tick(before, 1).state;

    assert.equal(dice(before).ticks, fixture.firstDueStep - 1);
    assert.equal(dice(before).gained, undefined);
    assert.equal(dice(after).ticks, fixture.firstDueStep);
    assert.equal(dice(after).gained, fixture.mechanic.service.handlers[0].do[0].payload.gain);
});

test(NAME.sameStep, () =>
{
    const runtime = probeRuntime(fixture.runtime);
    const before = runtime.tick(startedState(runtime), fixture.sameStep - 1).state;
    const result = runtime.tick(before, 1);

    assert.deepEqual(eventNames(result.events), fixture.sameStepEvents);
    assert.equal(dice(result.state).last, fixture.sameStepLast);
});

test(NAME.sameStepCancel, () =>
{
    const probe = fixture.cancelProbe;
    const runtime = probeRuntime(fixture.runtime, probe);
    const started = runtime.command(fixture.start, probe.startCommand).state;
    const result = runtime.tick(started, probe.steps);

    assert.deepEqual(eventNames(result.events), probe.events);
    assert.equal(dice(result.state).last, undefined);
    assert.equal(Object.hasOwn(result.state, fixture.timersField), false);
});

test(NAME.serviceContract, () =>
{
    const schema = JSON.parse(readFileSync(
        join(REPO_ROOT, fixture.serviceSchemaPath),
        fixture.fileEncoding,
    ));

    validateGameSchema(serviceOf(fixture), schema);
    validateGameSchema(serviceOf(fixture.cancelProbe), schema);
    fixture.badHandlerKeys.forEach((key) =>
    {
        const service = {
            mechanic: fixture.slug,
            handlers: [
                {
                    on: key,
                    do: [],
                },
            ],
        };

        assert.throws(() =>
        {
            validateGameSchema(service, schema);
        }, key);
    });
});

test(NAME.unchangedInput, () =>
{
    const runtime = probeRuntime(fixture.runtime);
    const state = deepFreeze(startedState(runtime));
    const hashBefore = HashState(state);

    runtime.tick(state, fixture.advanceSteps);

    assert.equal(HashState(state), hashBefore);
});

test(NAME.determinism, () =>
{
    const runtime = probeRuntime(fixture.runtime);
    const firstHash = HashState(runWithInputs(runtime));
    const secondHash = HashState(runWithInputs(probeRuntime(fixture.runtime)));

    assert.equal(firstHash, RUN.expectedHash);
    assert.equal(secondHash, firstHash);
});

test(NAME.chunks, () =>
{
    const runtime = probeRuntime(fixture.runtime);
    const state = startedState(runtime);
    const whole = runtime.tick(state, RUN.steps).state;

    assert.equal(HashState(runInChunks(runtime, state)), HashState(whole));
});

test(NAME.turnsRefuse, () =>
{
    const runtime = probeRuntime(fixture.turnsRuntime);

    assert.throws(() =>
    {
        runtime.tick(fixture.start, 1);
    }, failsWith(ERRORS.turns));
});

test(NAME.v1Refuse, () =>
{
    const runtime = probeRuntime(fixture.v1Runtime);

    assert.throws(() =>
    {
        runtime.tick({}, 1);
    }, failsWith(ERRORS.v1));
});

test(NAME.badDtMs, () =>
{
    fixture.badDtMs.forEach((dtMs) =>
    {
        assert.throws(() =>
        {
            probeRuntime({
                ...fixture.runtime,
                dtMs: dtMs ?? undefined,
            });
        }, failsWith(ERRORS.dtMs));
    });
});

test(NAME.badSteps, () =>
{
    const runtime = probeRuntime(fixture.runtime);

    fixture.badSteps.forEach((steps) =>
    {
        assert.throws(() =>
        {
            runtime.tick(fixture.start, steps);
        }, failsWith(ERRORS.steps));
    });
});

test(NAME.noClock, () =>
{
    fixture.noClock.files.forEach((file) =>
    {
        const source = readFileSync(join(REPO_ROOT, file), fixture.fileEncoding);

        fixture.noClock.words.forEach((word) =>
        {
            assert.equal(
                source.includes(word),
                false,
                file,
            );
        });
    });
});
