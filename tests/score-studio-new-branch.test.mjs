// New branch is wired once: the Git menu row is a real command, the branch picker runs the same
// flow, and the flow creates the branch, toasts it and tells its caller.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import menuMap from '../tools/score-studio/studio/workspace/menus/menuMap.json' with { type: 'json' };
import { StudioCommand } from '../tools/score-studio/studio/workspace/menus/menuCommandIndex.js';
import topbarConfig from '../tools/score-studio/studio/deployTopbar.json' with { type: 'json' };
import { CreateBranchFromStudio } from '../tools/score-studio/studio/git/newBranchFlow.js';

const NEW_BRANCH_COMMAND = 'menu-git-new-branch';
const BRANCH_MENU_SOURCE = new URL(
    '../tools/score-studio/studio/workspace/topbar/branchMenu.js',
    import.meta.url,
);

function fakeDeps({ name, answer })
{
    const calls = {
        asked: [],
        created: [],
        errors: [],
        successes: [],
    };
    return {
        calls,
        ask: async (note) =>
        {
            calls.asked.push(note);
            return name;
        },
        create: async (branch) =>
        {
            calls.created.push(branch);
            return answer;
        },
        notifyError: (message, retry) => calls.errors.push({
            message,
            retry,
        }),
        notifySuccess: (message) => calls.successes.push(message),
    };
}

test('the Git menu row is the New branch command and nothing is left not wired', () =>
{
    const rows = menuMap.menus.Git.filter((entry) => entry.command === NEW_BRANCH_COMMAND);
    assert.equal(rows.length, 1);
    assert.equal(StudioCommand(NEW_BRANCH_COMMAND).method, 'NewBranch');
    assert.ok(!menuMap.menus.Git.some((entry) => entry.notWired));
});

test('the branch picker row runs the shared New branch flow', () =>
{
    const source = readFileSync(fileURLToPath(BRANCH_MENU_SOURCE), 'utf8');
    assert.match(source, /run: NewBranch,/);
    assert.match(source, /CreateBranchFromStudio\(\{ onCreated: RefreshBranches \}\)/);
});

test('the name box starts with the feature prefix', () =>
{
    assert.equal(topbarConfig.featureBranchPrefix, 'feature/');
});

test('a name creates the branch, toasts it and tells the caller', async () =>
{
    const deps = fakeDeps({
        name: 'feature/Probe',
        answer: { ok: true },
    });
    const reported = [];
    const result = await CreateBranchFromStudio({ onCreated: (branch) => reported.push(branch) }, deps);
    assert.equal(result, 'feature/Probe');
    assert.deepEqual(deps.calls.created, ['feature/Probe']);
    assert.deepEqual(reported, ['feature/Probe']);
    assert.equal(deps.calls.successes.length, 1);
    assert.match(deps.calls.successes[0], /feature\/Probe/);
});

test('a cancelled modal creates nothing', async () =>
{
    const deps = fakeDeps({
        name: null,
        answer: { ok: true },
    });
    assert.equal(await CreateBranchFromStudio({}, deps), null);
    assert.deepEqual(deps.calls.created, []);
});

test('a refused name shows the server error with a retry and does not report', async () =>
{
    const deps = fakeDeps({
        name: 'bad name',
        answer: {
            ok: false,
            error: 'not a valid branch name',
        },
    });
    const reported = [];
    const result = await CreateBranchFromStudio({ onCreated: (branch) => reported.push(branch) }, deps);
    assert.equal(result, null);
    assert.deepEqual(reported, []);
    assert.match(deps.calls.errors[0].message, /not a valid branch name/);
    await deps.calls.errors[0].retry.run();
    assert.deepEqual(deps.calls.created, ['bad name', 'bad name']);
});

test('the note given to the flow reaches the name modal', async () =>
{
    const deps = fakeDeps({
        name: null,
        answer: { ok: true },
    });
    await CreateBranchFromStudio({ note: 'why' }, deps);
    assert.deepEqual(deps.calls.asked, ['why']);
});
