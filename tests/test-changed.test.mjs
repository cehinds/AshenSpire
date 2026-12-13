import assert from 'node:assert/strict';
import test from 'node:test';
import { LoadRegistry } from './helpers/test-registry-file.mjs';
import { ChangedPaths } from '../tools/workspace-dev/changedPaths.mjs';
import { ChangedPlan } from '../tools/workspace-dev/changedPlan.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';
import fixture from './fixtures/test-changed.json' with { type: 'json' };

const config = Settings.changed;

function gitInputs()
{
    const { flags, git } = config;
    const {
        base,
        sha,
        fork,
        paths,
    } = fixture.git;
    const commands = [
        [...git.commit, base + git.end],
        [...git.ancestor, sha],
        [
            ...git.changes,
            fork,
            ...git.committed,
        ],
        [...git.changes, ...git.staged],
        [...git.changes, ...git.working],
        git.untracked,
    ];
    const outputs = [
        sha,
        fork,
        ...paths.map(path => path + git.null + path + git.null),
    ];
    const result = ChangedPaths([flags.base, base], command =>
    {
        assert.deepEqual(command, commands.shift());
        return outputs.shift();
    });
    assert.deepEqual(result.paths, [...paths].sort());
    assert.equal(commands.length, 0);
    return result.paths;
}

function switchedOff()
{
    const registry = LoadRegistry();
    registry.files[fixture.disabled] = {
        on: false,
        reason: fixture.reason,
    };
    const plan = ChangedPlan([fixture.disabled], registry);
    assert.ok(!plan.files.has(fixture.disabled));
    assert.ok([...plan.incomplete].some(row => row.includes(fixture.reason)));
    assert.ok(plan.files.has(config.fallback));
}

test(fixture.name, () =>
{
    const selection = ChangedPlan(gitInputs());
    assert.equal(selection.incomplete.size, 0);
    assert.deepEqual([...selection.files.keys()].sort(), fixture.git.expected);
    const self = ChangedPlan(fixture.testPaths);
    assert.deepEqual([...self.files.keys()], [fixture.testFile]);
    assert.equal(self.files.get(fixture.testFile).size, fixture.testPaths.length);
    const explicit = ChangedPaths(fixture.override, assert.fail);
    assert.ok(explicit.list);
    assert.deepEqual(explicit.paths, fixture.expected);
    for (const args of fixture.badArgs)
    {
        const attempted = [];
        assert.throws(() => ChangedPaths(args, command => attempted.push(command)));
        assert.deepEqual(attempted, []);
    }
    const unknown = ChangedPlan([fixture.unknown]);
    assert.equal(unknown.incomplete.size, 1);
    assert.ok(unknown.files.has(config.fallback));
    switchedOff();
});
