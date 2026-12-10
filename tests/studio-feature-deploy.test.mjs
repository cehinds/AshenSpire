// Deploy to a feature branch and the create-branch route, against a temporary bare repository so
// nothing reaches the real origin: only Studio-owned paths are committed, the branch is pushed, a
// protected branch is refused, and no pull request is opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { LoadDeployConfig } from '../tools/deploy-lists-io.mjs';
import { HandleDeployRequest } from '../tools/studio-deploy-routes.mjs';
import { DeployToFeatureBranch } from '../tools/studio-feature-deploy.mjs';

const config = LoadDeployConfig();
const OWNED_EDIT = 'games/ashenspire/content/balance.json';
const OWNED_NEW = 'games/ashenspire/packs/core/extra.json';
const UNOWNED_EDIT = 'docs/notes.md';
const UNOWNED_NEW = 'scratch.txt';
const FEATURE_BRANCH = 'feature/Probe';
const LOCAL_HOST = 'localhost:4231';

function git(directory, ...args)
{
    return execFileSync('git', args, {
        cwd: directory,
        encoding: 'utf8',
    }).trim();
}

function write(directory, path, text)
{
    const target = join(directory, path);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, text);
}

function makeRepository()
{
    const base = mkdtempSync(join(tmpdir(), 'studio-feature-deploy-'));
    const remote = join(base, 'origin.git');
    const work = join(base, 'work');
    mkdirSync(work);
    git(base, 'init', '--bare', '-b', 'dev', remote);
    git(work, 'init', '-b', FEATURE_BRANCH);
    git(work, 'config', 'user.name', 'Studio Test');
    git(work, 'config', 'user.email', 'studio@example.test');
    git(work, 'config', 'commit.gpgsign', 'false');
    git(work, 'remote', 'add', config.gitRemote, remote);
    write(work, OWNED_EDIT, '{}\n');
    write(work, UNOWNED_EDIT, 'one\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-m', 'start');
    return {
        base,
        remote,
        work,
    };
}

function dirtyTheTree(work)
{
    write(work, OWNED_EDIT, '{"changed":true}\n');
    write(work, OWNED_NEW, '{}\n');
    write(work, UNOWNED_EDIT, 'two\n');
    write(work, UNOWNED_NEW, 'loose\n');
}

function withRepository(run)
{
    return async () =>
    {
        const repository = makeRepository();
        try
        {
            await run(repository);
        }
        finally
        {
            rmSync(repository.base, {
                recursive: true,
                force: true,
            });
        }
    };
}

test('commits only the Studio-owned files, pushes the branch and opens no pull request',
    withRepository(async ({ remote, work }) =>
    {
        dirtyTheTree(work);
        const result = await DeployToFeatureBranch(work, config);
        assert.equal(result.ok, true, result.error);
        assert.equal(result.branch, FEATURE_BRANCH);
        assert.equal(result.committed, true);
        assert.deepEqual([...result.files].sort(), [OWNED_EDIT, OWNED_NEW].sort());
        const pushedFiles = git(remote, 'show', '--name-only', '--format=%s', FEATURE_BRANCH)
            .split('\n')
            .filter(Boolean);
        assert.equal(pushedFiles[0], config.featureDeploy.commitMessage);
        assert.deepEqual(pushedFiles.slice(1).sort(), [OWNED_EDIT, OWNED_NEW].sort());
        assert.equal(git(remote, 'rev-parse', FEATURE_BRANCH), result.commit);
        const stillDirty = git(work, 'status', '--porcelain');
        assert.match(stillDirty, /docs\/notes\.md/);
        assert.match(stillDirty, /scratch\.txt/);
    }));

test('with nothing saved it pushes the branch as it is and says it committed nothing',
    withRepository(async ({ remote, work }) =>
    {
        const result = await DeployToFeatureBranch(work, config);
        assert.equal(result.ok, true, result.error);
        assert.equal(result.committed, false);
        assert.deepEqual(result.files, []);
        assert.equal(git(remote, 'rev-parse', FEATURE_BRANCH), git(work, 'rev-parse', 'HEAD'));
    }));

test('each protected branch is refused before anything is committed or pushed',
    withRepository(async ({ remote, work }) =>
    {
        dirtyTheTree(work);
        const before = git(work, 'rev-parse', 'HEAD');
        for (const protectedName of config.featureDeploy.protectedBranches)
        {
            git(work, 'switch', '-C', protectedName);
            const result = await DeployToFeatureBranch(work, config);
            assert.equal(result.ok, false, protectedName);
            assert.match(result.error, new RegExp(protectedName));
            assert.equal(git(work, 'rev-parse', 'HEAD'), before);
            assert.equal(git(remote, 'branch', '--list', protectedName), '');
        }
    }));

test('a branch outside the allowed prefixes is refused and nothing is committed',
    withRepository(async ({ remote, work }) =>
    {
        git(work, 'switch', '-c', 'chore/Other');
        dirtyTheTree(work);
        const before = git(work, 'rev-parse', 'HEAD');
        const result = await DeployToFeatureBranch(work, config);
        assert.equal(result.ok, false);
        assert.match(result.error, /chore\/Other/);
        assert.equal(git(work, 'rev-parse', 'HEAD'), before);
        assert.equal(git(work, 'diff', '--cached', '--name-only'), '');
        assert.equal(git(remote, 'branch', '--list', 'chore/Other'), '');
    }));

function postRequest(path, body)
{
    const request = Readable.from([Buffer.from(JSON.stringify(body))]);
    request.method = 'POST';
    request.url = path;
    request.socket = { remoteAddress: '127.0.0.1' };
    request.headers = {
        host: LOCAL_HOST,
        origin: `http://${LOCAL_HOST}`,
        'content-type': 'application/json',
    };
    return request;
}

async function post(path, body, root)
{
    const reply = {};
    const response = {
        writeHead: (status) =>
        {
            reply.status = status;
        },
        end: (text) =>
        {
            reply.body = JSON.parse(text);
        },
    };
    await HandleDeployRequest(postRequest(path, body), response, path, {
        root,
        editorWrite: true,
    });
    return reply;
}

test('the create route makes the branch from the current one and switches to it',
    withRepository(async ({ work }) =>
    {
        const start = git(work, 'rev-parse', 'HEAD');
        const made = await post(config.endpoints.gitBranch, { name: 'feature/Created' }, work);
        assert.equal(made.status, 200, made.body.error);
        assert.equal(git(work, 'branch', '--show-current'), 'feature/Created');
        assert.equal(git(work, 'rev-parse', 'HEAD'), start);
    }));

test('the create route refuses a bad name and one that already exists',
    withRepository(async ({ work }) =>
    {
        const bad = await post(config.endpoints.gitBranch, { name: 'bad name' }, work);
        assert.equal(bad.status, 400);
        assert.match(bad.body.error, /not a valid branch name/);
        const repeated = await post(config.endpoints.gitBranch, { name: FEATURE_BRANCH }, work);
        assert.equal(repeated.status, 400);
    }));

test('the feature deploy route answers the pushed commit and branch',
    withRepository(async ({ remote, work }) =>
    {
        dirtyTheTree(work);
        const deployed = await post(config.endpoints.gitFeatureDeploy, {}, work);
        assert.equal(deployed.status, 200, deployed.body.error);
        assert.equal(deployed.body.branch, FEATURE_BRANCH);
        assert.equal(git(remote, 'rev-parse', FEATURE_BRANCH), deployed.body.commit);
        git(work, 'switch', '-C', config.featureDeploy.protectedBranches[0]);
        const refused = await post(config.endpoints.gitFeatureDeploy, {}, work);
        assert.equal(refused.status, 400);
    }));
