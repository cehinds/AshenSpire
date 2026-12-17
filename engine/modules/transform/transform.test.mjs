// The transform module's cases (cases.json) and declarations.
// Run: node --test engine/modules/transform
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './cases.json' with { type: 'json' };
import config from './transformConfig.json' with { type: 'json' };
import manifest from './module.json' with { type: 'json' };
import componentsSchema from './components.schema.json' with { type: 'json' };
import { TransformModule } from './transform.js';
import { ModuleComponentDefaults } from '../../runtime/adapters/moduleComponents.mjs';

const NAMES = cases.testNames;
const PATH = config.componentsPath;

function deepFreeze(value)
{
    if (Object(value) === value)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function stateOf(entities)
{
    const entries = Object.entries(entities).map(([entityId, components]) =>
    {
        return [
            entityId,
            {
                tags: [],
                [PATH.components]: structuredClone(components),
            },
        ];
    });

    return deepFreeze({
        [PATH.root]: Object.fromEntries(entries),
    });
}

function componentsOf(state, entityIds)
{
    return Object.fromEntries(entityIds.map((entityId) =>
    {
        return [entityId, state[PATH.root][entityId][PATH.components]];
    }));
}

function runOps(state, ops = [])
{
    return ops.reduce((current, step) =>
    {
        return TransformModule.Commands[step.op](current, step.params);
    }, state);
}

function runCase(testCase)
{
    const state = runOps(stateOf(cases.entities), testCase.ops);

    if (!testCase.query)
    {
        return componentsOf(state, Object.keys(testCase.expect.entities));
    }

    return TransformModule.Queries[testCase.query.name](state, testCase.query.params);
}

function expectedOf(testCase)
{
    return testCase.query
        ? testCase.expect.result
        : testCase.expect.entities;
}

cases.cases.forEach((testCase) =>
{
    test(testCase.name, () =>
    {
        if (testCase.expect.error !== undefined)
        {
            assert.throws(
                () =>
                {
                    runCase(testCase);
                },
                (error) =>
                {
                    return error.message.includes(testCase.expect.error);
                },
            );
            return;
        }

        assert.deepEqual(
            runCase(testCase),
            expectedOf(testCase),
        );
    });
});

test(NAMES.componentDefaults, () =>
{
    const declared = ModuleComponentDefaults([manifest.id]);

    manifest.components.forEach((name) =>
    {
        assert.deepEqual(
            declared[name],
            componentsSchema.properties[name].default,
        );
    });
});

test(NAMES.noMutation, () =>
{
    const opCases = cases.cases.filter((testCase) =>
    {
        return testCase.ops && testCase.expect.entities;
    });

    opCases.forEach((testCase) =>
    {
        const state = stateOf(cases.entities);
        const next = runOps(state, testCase.ops);

        assert.deepEqual(state, stateOf(cases.entities));
        assert.notEqual(next, state);
    });
});

test(NAMES.install, () =>
{
    const state = stateOf(cases.entities);

    assert.equal(TransformModule.Install(state), state);
    assert.equal(TransformModule.Id, manifest.id);
});

test(NAMES.opsAndQueriesNamed, () =>
{
    const named = [
        ...Object.values(config.opNames).map((name) =>
        {
            return TransformModule.Commands[name];
        }),
        ...Object.values(config.queryNames).map((name) =>
        {
            return TransformModule.Queries[name];
        }),
    ];

    assert.ok(named.every((implementation) =>
    {
        return implementation instanceof Function;
    }));
});
