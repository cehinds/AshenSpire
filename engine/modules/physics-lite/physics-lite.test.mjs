// The physics-lite module's cases (cases.json), its tick handler and its declarations.
// Run: node --test "engine/modules/physics-lite/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './cases.json' with { type: 'json' };
import config from './physicsConfig.json' with { type: 'json' };
import defaults from './defaults.json' with { type: 'json' };
import manifest from './module.json' with { type: 'json' };
import componentsSchema from './components.schema.json' with { type: 'json' };
import transformConfig from '../transform/transformConfig.json' with { type: 'json' };
import { PhysicsLiteModule } from './physics-lite.js';
import { Clock } from '../../runtime/clock.js';
import { ModuleComponentDefaults } from '../../runtime/adapters/moduleComponents.mjs';
import { ReadPath } from '../../runtime/statePaths.js';
import timeConfig from '../../runtime/timeConfig.json' with { type: 'json' };

const NAMES = cases.testNames;
const PATH = transformConfig.componentsPath;
const COMPONENTS = transformConfig.componentNames;
const STEP = config.opNames.step;
const OVERLAPS = config.queryNames.overlaps;

function deepFreeze(value)
{
    if (Object(value) === value)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function entityOf(placement)
{
    return {
        tags: [],
        [PATH.components]: {
            [COMPONENTS.transform]: {
                x: placement.x,
                y: placement.y,
                rotation: 0,
            },
            [COMPONENTS.body]: {
                vx: placement.vx ?? 0,
                vy: placement.vy ?? 0,
                width: placement.width ?? cases.bodySize.width,
                height: placement.height ?? cases.bodySize.height,
            },
        },
    };
}

function worldState(
    bodies,
    settings = {},
    dtMs = cases.dtMs,
)
{
    const entities = Object.fromEntries(
        Object.entries(bodies).map(([entityId, placement]) =>
        {
            return [entityId, entityOf(placement)];
        }),
    );
    const bare = {
        [PATH.root]: entities,
        time: {
            tick: 0,
            dtMs,
        },
    };

    return deepFreeze(PhysicsLiteModule.Install(bare, {
        ...cases.caseSettings,
        ...settings,
    }));
}

function placementOf(state, entityId)
{
    const components = state[PATH.root][entityId][PATH.components];
    const transform = components[COMPONENTS.transform];
    const body = components[COMPONENTS.body];

    return {
        x: transform.x,
        y: transform.y,
        vx: body.vx,
        vy: body.vy,
    };
}

function stepTimes(
    state,
    times,
    dtMs,
)
{
    return Array.from({ length: times }).reduce((current) =>
    {
        return PhysicsLiteModule.Commands[STEP](current, { dtMs });
    }, state);
}

function stepParams(testCase)
{
    const dtMs = testCase.dtMs === undefined
        ? cases.dtMs
        : testCase.dtMs;

    return dtMs === null
        ? {}
        : { dtMs };
}

function runTicks(state, ticks)
{
    const clock = Clock(
        {
            time: timeConfig.modes.tick,
            dtMs: cases.dtMs,
        },
        {
            generic: true,
            start: (startState) =>
            {
                return {
                    state: startState,
                    events: [],
                };
            },
            finish: (finalState) =>
            {
                return finalState;
            },
            dispatch: (run, key) =>
            {
                const handler = PhysicsLiteModule.On[key];

                run.state = handler
                    ? handler(run.state)
                    : run.state;
            },
        },
    );

    return clock.Tick(state, ticks).state;
}

cases.steps.forEach((testCase) =>
{
    test(testCase.name, () =>
    {
        const state = worldState(
            {
                [cases.entityId]: testCase.start,
            },
            testCase.settings,
            testCase.stateDtMs,
        );
        const next = PhysicsLiteModule.Commands[STEP](state, stepParams(testCase));

        assert.deepEqual(
            placementOf(next, cases.entityId),
            testCase.expect.state,
        );
    });
});

cases.overlaps.forEach((testCase) =>
{
    test(testCase.name, () =>
    {
        const state = worldState(testCase.boxes);
        const entityIds = Object.keys(testCase.boxes);
        const forward = PhysicsLiteModule.Queries[OVERLAPS](state, {
            a: entityIds[0],
            b: entityIds[1],
        });
        const backward = PhysicsLiteModule.Queries[OVERLAPS](state, {
            a: entityIds[1],
            b: entityIds[0],
        });

        assert.equal(forward, testCase.expect.result);
        assert.equal(backward, testCase.expect.result);
    });
});

test(NAMES.componentDefaults, () =>
{
    const declared = ModuleComponentDefaults([manifest.id]);

    manifest.globals.forEach((name) =>
    {
        assert.deepEqual(
            declared[name],
            componentsSchema.properties[name].default,
        );
    });
});

test(NAMES.install, () =>
{
    const state = worldState({});

    assert.deepEqual(
        ReadPath(state, config.statePath),
        cases.installExpect,
    );
    assert.equal(PhysicsLiteModule.Id, manifest.id);
});

test(NAMES.createDefaults, () =>
{
    const world = PhysicsLiteModule.Create();

    assert.equal(world.unitsPerPixel, defaults.unitsPerPixel);
    assert.equal(world.edge, defaults.edge);
    assert.equal(world.bounds.right, defaults.bounds.right * defaults.unitsPerPixel);
});

test(NAMES.unknownEdge, () =>
{
    assert.throws(
        () =>
        {
            PhysicsLiteModule.Create({
                edge: cases.badEdge,
            });
        },
        (error) =>
        {
            return error.message.includes(cases.badEdgeError);
        },
    );
});

test(NAMES.notInstalled, () =>
{
    assert.throws(
        () =>
        {
            PhysicsLiteModule.Commands[STEP]({}, {});
        },
        (error) =>
        {
            return error.message.includes(cases.notInstalledError);
        },
    );
});

test(NAMES.noMutation, () =>
{
    const bodies = {
        [cases.entityId]: cases.tickRun.start,
    };
    const state = worldState(bodies);
    const next = PhysicsLiteModule.Commands[STEP](state, {});

    assert.deepEqual(state, worldState(bodies));
    assert.notDeepEqual(next, state);
});

test(NAMES.tickHandler, () =>
{
    const state = worldState({
        [cases.entityId]: cases.tickRun.start,
    });
    const ticked = runTicks(state, cases.tickRun.ticks);
    const stepped = stepTimes(
        state,
        cases.tickRun.ticks,
        cases.dtMs,
    );

    assert.equal(ticked.time.tick, cases.tickRun.ticks);
    assert.deepEqual(
        placementOf(ticked, cases.entityId),
        placementOf(stepped, cases.entityId),
    );
});

test(NAMES.longRun, () =>
{
    const state = worldState({
        [cases.entityId]: cases.longRun.start,
    });
    const ticked = runTicks(state, cases.longRun.ticks);

    assert.deepEqual(
        placementOf(ticked, cases.entityId),
        cases.longRun.expect,
    );
});

test(NAMES.opsAndQueriesNamed, () =>
{
    const named = [
        ...Object.values(config.opNames).map((name) =>
        {
            return PhysicsLiteModule.Commands[name];
        }),
        ...Object.values(config.queryNames).map((name) =>
        {
            return PhysicsLiteModule.Queries[name];
        }),
        PhysicsLiteModule.On[timeConfig.handlerKeys.tick],
    ];

    assert.ok(named.every((implementation) =>
    {
        return implementation instanceof Function;
    }));
});
