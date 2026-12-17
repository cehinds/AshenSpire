// The grid module's cases (cases.json) and declarations.
// Run: node --test "engine/modules/grid/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './cases.json' with { type: 'json' };
import config from './gridConfig.json' with { type: 'json' };
import defaults from './defaults.json' with { type: 'json' };
import manifest from './module.json' with { type: 'json' };
import componentsSchema from './components.schema.json' with { type: 'json' };
import { GridModule } from './grid.js';
import { ModuleComponentDefaults } from '../../runtime/adapters/moduleComponents.mjs';
import { ReadPath, WritePath } from '../../runtime/statePaths.js';

const NAMES = cases.testNames;

function gridFromRows(rows)
{
    const empty = GridModule.Create({
        width: rows[0].length,
        height: rows.length,
        emptyValue: defaults.emptyValue,
    });

    return {
        ...empty,
        cells: rows.flatMap((row) =>
        {
            return [...row].map(Number);
        }),
    };
}

function rowsFromGrid(grid)
{
    return Array.from({ length: grid.height }, (unused, row) =>
    {
        const start = row * grid.width;

        return grid.cells.slice(start, start + grid.width).join('');
    });
}

function deepFreeze(value)
{
    if (Object(value) === value)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function withShape(params)
{
    return params.shape === undefined
        ? params
        : {
            ...params,
            shape: cases.shapes[params.shape],
        };
}

function stateOf(rows)
{
    return deepFreeze(WritePath(
        {},
        config.statePath,
        gridFromRows(rows),
    ));
}

function runOps(state, ops = [])
{
    return ops.reduce((current, step) =>
    {
        return GridModule.Commands[step.op](current, withShape(step.params));
    }, state);
}

function runCase(testCase)
{
    const state = runOps(stateOf(testCase.rows), testCase.ops);

    if (!testCase.query)
    {
        return rowsFromGrid(ReadPath(state, config.statePath));
    }

    return GridModule.Queries[testCase.query.name](state, withShape(testCase.query.params));
}

function expectedOf(testCase)
{
    return testCase.query
        ? testCase.expect.result
        : testCase.expect.rows;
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
    const names = [
        ...manifest.components,
        ...manifest.globals,
    ];

    names.forEach((name) =>
    {
        assert.deepEqual(
            declared[name],
            componentsSchema.properties[name].default,
        );
    });
});

test(NAMES.createDefaults, () =>
{
    const grid = GridModule.Create();

    assert.equal(grid.width, defaults.width);
    assert.equal(grid.height, defaults.height);
    assert.equal(grid.cells.length, defaults.width * defaults.height);
    assert.ok(grid.cells.every((value) =>
    {
        return value === defaults.emptyValue;
    }));
});

test(NAMES.install, () =>
{
    const installed = GridModule.Install({}, cases.installSettings);
    const grid = ReadPath(installed, config.statePath);

    assert.equal(grid.width, cases.installSettings.width);
    assert.equal(grid.height, defaults.height);
    assert.equal(GridModule.Id, manifest.id);
});

test(NAMES.createRefusesSize, () =>
{
    assert.throws(
        () =>
        {
            GridModule.Create(cases.badSize);
        },
        (error) =>
        {
            return error.message.includes(cases.badSizeError);
        },
    );
});

test(NAMES.noMutation, () =>
{
    const opCases = cases.cases.filter((testCase) =>
    {
        return !testCase.query && testCase.expect.rows;
    });

    opCases.forEach((testCase) =>
    {
        const state = stateOf(testCase.rows);
        const next = runOps(state, testCase.ops);

        assert.deepEqual(
            rowsFromGrid(ReadPath(state, config.statePath)),
            testCase.rows,
        );
        assert.notEqual(next, state);
    });
});

test(NAMES.opsAndQueriesNamed, () =>
{
    const named = [
        ...Object.values(config.opNames).map((name) =>
        {
            return GridModule.Commands[name];
        }),
        ...Object.values(config.queryNames).map((name) =>
        {
            return GridModule.Queries[name];
        }),
    ];

    assert.ok(named.every((implementation) =>
    {
        return implementation instanceof Function;
    }));
});
