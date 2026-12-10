// The Feature branch run target: it is in the target menu, it offers New branch when the current
// branch is not a feature branch, and it reports the pushed commit and branch.
import test from 'node:test';
import assert from 'node:assert/strict';
import topbarConfig from '../tools/score-studio/studio/deployTopbar.json' with { type: 'json' };
import deployListsText from '../tools/score-studio/studioText/deployLists.json' with { type: 'json' };

globalThis.location ??= {
    hostname: 'localhost',
    search: '',
};
globalThis.localStorage ??= {
    getItem: () => null,
    setItem()
    {},
    removeItem()
    {},
};

const { DeployToFeatureBranch } = await import(
    '../tools/score-studio/studio/git/featureDeploy.js'
);

const FEATURE_TARGET = 'featureBranch';
const COMMIT = 'abcdef0123456789';

function fakeDeps({
    current,
    created = null,
    answer,
    dirty = false,
})
{
    const calls = {
        createBranch: [],
        deploy: 0,
        errors: [],
        infos: [],
        successes: [],
    };
    return {
        calls,
        currentBranch: () => current,
        createBranch: async (options) =>
        {
            calls.createBranch.push(options);
            await options.onCreated?.(created);
            return created;
        },
        deploy: async () =>
        {
            calls.deploy += 1;
            return answer;
        },
        isDirty: () => dirty,
        notifyError: (message, retry) => calls.errors.push({
            message,
            retry,
        }),
        notifyInfo: (message) => calls.infos.push(message),
        notifySuccess: (message) => calls.successes.push(message),
    };
}

function deployed(branch, files)
{
    return {
        ok: true,
        data: {
            branch,
            commit: COMMIT,
            committed: files.length > 0,
            files,
        },
    };
}

test('the target menu has a Feature branch row that needs the local server and has words', () =>
{
    const target = topbarConfig.targets.find((candidate) => candidate.id === FEATURE_TARGET);
    assert.equal(target.action, topbarConfig.actions.featureBranch);
    assert.equal(target.usesLocalServer, true);
    const words = deployListsText.topbar.targets[FEATURE_TARGET];
    assert.ok(words.label);
    assert.ok(words.hint);
});

test('on a feature branch it pushes and reports the short commit, branch and file count', async () =>
{
    const deps = fakeDeps({
        current: 'feature/Probe',
        answer: deployed('feature/Probe', ['games/ashenspire/content/a.json']),
    });
    const data = await DeployToFeatureBranch(undefined, deps);
    assert.equal(data.branch, 'feature/Probe');
    assert.deepEqual(deps.calls.createBranch, []);
    assert.equal(deps.calls.successes.length, 1);
    assert.match(deps.calls.successes[0], /abcdef0/);
    assert.match(deps.calls.successes[0], /feature\/Probe/);
    assert.match(deps.calls.successes[0], /1 saved file\)/);
});

test('with nothing saved the toast says no new changes were committed', async () =>
{
    const deps = fakeDeps({
        current: 'feature/Probe',
        answer: deployed('feature/Probe', []),
    });
    await DeployToFeatureBranch(undefined, deps);
    assert.match(deps.calls.successes[0], /No new saved changes/);
});

test('off a feature branch it offers New branch first and then deploys the new one', async () =>
{
    const deps = fakeDeps({
        current: 'dev',
        created: 'feature/Fresh',
        answer: deployed('feature/Fresh', ['games/ashenspire/content/a.json']),
    });
    const changed = [];
    await DeployToFeatureBranch((name) => changed.push(name), deps);
    assert.equal(deps.calls.createBranch.length, 1);
    assert.match(deps.calls.createBranch[0].note, /dev/);
    assert.deepEqual(changed, ['feature/Fresh']);
    assert.equal(deps.calls.deploy, 1);
});

test('cancelling the New branch modal deploys nothing', async () =>
{
    const deps = fakeDeps({
        current: 'dev',
        created: null,
        answer: deployed('x', []),
    });
    assert.equal(await DeployToFeatureBranch(undefined, deps), null);
    assert.equal(deps.calls.deploy, 0);
});

test('a refusal shows the server error with Retry, and unsaved edits are named', async () =>
{
    const deps = fakeDeps({
        current: 'feature/Probe',
        dirty: true,
        answer: {
            ok: false,
            error: 'push rejected',
        },
    });
    assert.equal(await DeployToFeatureBranch(undefined, deps), null);
    assert.match(deps.calls.errors[0].message, /push rejected/);
    assert.equal(deps.calls.infos.length, 1);
    await deps.calls.errors[0].retry.run();
    assert.equal(deps.calls.deploy, 2);
});
