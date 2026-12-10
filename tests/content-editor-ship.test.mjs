// Studio change list and Ship: one row per changed field since dev, and a ship that refuses on a
// failed check, streams its lines and finds the pull request link. Words come from contentApi.json.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { ListContentChanges } from '../tools/content-editor-changes.mjs';
import { ApiMessage, CONTENT_API } from '../tools/content-editor-config.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { ContentGate } from '../tools/content-editor-gate.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { RunShipScript, ShipJob, StartShip } from '../tools/content-editor-ship.mjs';
import { FakeRequest, FakeResponse, LOCAL_HOST } from './helpers/content-editor-requests.mjs';

const ROUTES_PATH = 'games/ashenspire/packs/core/routes.json';
const TABLE_PATH = 'games/ashenspire/content/rewards.csv';
const ADDED_PATH = 'games/ashenspire/content/newTable.json';
const BASE_REF = 'refs/remotes/origin/dev';
const PULL_URL = 'https://github.com/owner/game/pull/42';
const SHIP_TITLE = 'Tune routes';
const EXIT_FAILED = 1;
const EXIT_OK = 0;
const POLL_DELAY_MS = 5;
const POLL_LIMIT = 200;
const STUDIO_HEADERS = {
    origin: `http://${LOCAL_HOST}`,
    'content-type': 'application/json',
};
const roots = [];

after(() =>
{
    roots.forEach((root) => rmSync(root, {
        recursive: true,
        force: true,
    }));
});

function tempRoot()
{
    const root = mkdtempSync(join(tmpdir(), 'ship-test-'));
    roots.push(root);
    return root;
}

function writeRepoFile(
    root,
    path,
    text,
)
{
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
}

function git(root, args)
{
    const plainLineEndings = [
        '-c',
        'core.autocrlf=false',
        ...args,
    ];
    return execFileSync('git', plainLineEndings, {
        cwd: root,
        encoding: 'utf8',
    });
}

function repoAtDev(files)
{
    const root = tempRoot();
    git(root, ['init', '--quiet']);
    Object.entries(files).forEach(([path, text]) => writeRepoFile(
        root,
        path,
        text,
    ));
    git(root, ['add', '.']);
    git(root, [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        'commit',
        '--quiet',
        '-m',
        'base',
    ]);
    git(root, ['update-ref', BASE_REF, 'HEAD']);
    return root;
}

function delay(milliseconds)
{
    return new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));
}

async function finished(job)
{
    for (let attempt = 0; attempt < POLL_LIMIT; attempt++)
    {
        if (job.finished)
        {
            return job.Status();
        }
        await delay(POLL_DELAY_MS);
    }
    throw new Error('ship did not finish');
}

function shipRequest(title)
{
    return FakeRequest({
        method: 'POST',
        url: CONTENT_API.routes.ship,
        body: JSON.stringify({ title }),
        headers: STUDIO_HEADERS,
    });
}

function passingCheck()
{
    return async () => ({
        ok: true,
        lines: ['ok   Build game packs'],
    });
}

test('the change list names each changed field with its old and new value', () =>
{
    const root = repoAtDev({
        [ROUTES_PATH]: '{\n  "maxBranches": 3\n}\n',
        [TABLE_PATH]: 'id,gold\nchest,10\n',
    });
    writeRepoFile(root, ROUTES_PATH, '{\n  "maxBranches": 4\n}\n');
    writeRepoFile(root, TABLE_PATH, 'id,gold\nchest,12\n');
    writeRepoFile(root, ADDED_PATH, '{}\n');
    const changes = ListContentChanges(root);
    const paths = changes.files.map((file) => file.path);
    assert.deepEqual(paths, [ADDED_PATH, TABLE_PATH, ROUTES_PATH]);
    const routes = changes.files.find((file) => file.path === ROUTES_PATH);
    assert.equal(routes.state, 'changed');
    assert.equal(routes.rows.length, 1);
    assert.equal(routes.rows[0].field, 'maxBranches');
    assert.equal(routes.rows[0].before, '3');
    assert.equal(routes.rows[0].after, '4');
    const table = changes.files.find((file) => file.path === TABLE_PATH);
    assert.equal(table.rows[0].before, '10');
    assert.equal(table.rows[0].after, '12');
    const added = changes.files.find((file) => file.path === ADDED_PATH);
    assert.equal(added.state, 'added');
    assert.equal(added.rows[0].after, '');
});

test('a file that no longer parses is listed with its error, not dropped', () =>
{
    const root = repoAtDev({ [ROUTES_PATH]: '{}\n' });
    writeRepoFile(root, ROUTES_PATH, '{ broken');
    const [file] = ListContentChanges(root).files;
    assert.equal(file.path, ROUTES_PATH);
    assert.ok(file.error);
    assert.deepEqual(file.rows, []);
});

test('ship refuses when the check fails and never runs the ship script', async () =>
{
    const job = new ShipJob();
    let shipped = false;
    StartShip(job, new ContentGate(), {
        root: tempRoot(),
        title: '',
        runCheck: async () => ({
            ok: false,
            lines: ['FAIL Check game packs'],
        }),
        runShip: async () =>
        {
            shipped = true;
            return EXIT_OK;
        },
    });
    const status = await finished(job);
    assert.equal(status.ok, false);
    assert.equal(shipped, false);
    assert.ok(status.lines.includes(ApiMessage('shipCheckFailed')));
});

test('ship refuses while a save is in flight or another ship runs', async () =>
{
    const gate = new ContentGate();
    let finishSave = null;
    const saving = gate.RunSave(() => new Promise((resolvePromise) =>
    {
        finishSave = resolvePromise;
    }));
    const request = {
        root: tempRoot(),
        title: '',
        runCheck: passingCheck(),
        runShip: async () => EXIT_OK,
    };
    await delay(POLL_DELAY_MS);
    assert.throws(() => StartShip(new ShipJob(), gate, request), {
        message: ApiMessage('savePending'),
    });
    finishSave();
    await saving;
    const job = new ShipJob();
    StartShip(job, gate, request);
    assert.throws(() => StartShip(job, gate, request), { message: ApiMessage('shipBusy') });
    await finished(job);
});

test('the ship route streams the script lines and finds the pull request link', async () =>
{
    const response = FakeResponse();
    const titles = [];
    await HandleContentRequest(shipRequest(` ${SHIP_TITLE} `), response, {
        root: tempRoot(),
        editorWrite: true,
        runCheck: passingCheck(),
        runShip: async (root, title, onLine) =>
        {
            titles.push(title);
            onLine('Shipping:');
            onLine(`Pull request: ${PULL_URL}`);
            return EXIT_OK;
        },
    });
    assert.equal(response.status, CONTENT_STATUS.ok);
    let status = response.body;
    for (let attempt = 0; attempt < POLL_LIMIT && !status.finished; attempt++)
    {
        await delay(POLL_DELAY_MS);
        const poll = FakeResponse();
        const url = `${CONTENT_API.routes.ship}?since=0`;
        await HandleContentRequest(FakeRequest({ method: 'GET', url }), poll, {
            root: tempRoot(),
            editorWrite: true,
        });
        status = poll.body;
    }
    assert.equal(status.ok, true);
    assert.equal(status.url, PULL_URL);
    assert.deepEqual(titles, [SHIP_TITLE]);
    assert.ok(status.lines.includes('Shipping:'));
});

test('a failed ship script ends the job with its exit code', async () =>
{
    const job = new ShipJob();
    StartShip(job, new ContentGate(), {
        root: tempRoot(),
        title: '',
        runCheck: passingCheck(),
        runShip: async () => EXIT_FAILED,
    });
    const status = await finished(job);
    assert.equal(status.ok, false);
    assert.ok(status.lines.includes(ApiMessage('shipFailed', { code: EXIT_FAILED })));
});

test('RunShipScript runs the configured script with the title and reads both streams', async () =>
{
    const root = tempRoot();
    const script = [
        'console.log(process.argv.slice(2).join("|"));',
        'console.error("warned");',
        'process.exitCode = 3;',
    ].join('\n');
    writeRepoFile(root, CONTENT_API.ship.script, script);
    const lines = [];
    const code = await RunShipScript(root, SHIP_TITLE, (line) => lines.push(line));
    assert.equal(code, 3);
    assert.deepEqual(lines.sort(), [SHIP_TITLE, 'warned'].sort());
});

test('a title written like a flag reaches ship as a plain title', async () =>
{
    const root = tempRoot();
    writeRepoFile(root, CONTENT_API.ship.script, 'console.log(process.argv.slice(2).join("|"));');
    const lines = [];
    await RunShipScript(root, `--${SHIP_TITLE}`, (line) => lines.push(line));
    assert.deepEqual(lines, [SHIP_TITLE]);
});

test('the dry-run variable makes the ship script only list its edits', async () =>
{
    const root = tempRoot();
    writeRepoFile(root, CONTENT_API.ship.script, 'console.log(process.argv.slice(2).join("|"));');
    const lines = [];
    process.env[CONTENT_API.ship.dryRunVariable] = '1';
    try
    {
        await RunShipScript(root, SHIP_TITLE, (line) => lines.push(line));
    }
    finally
    {
        delete process.env[CONTENT_API.ship.dryRunVariable];
    }
    assert.deepEqual(lines, [`${CONTENT_API.ship.dryRunFlag}|${SHIP_TITLE}`]);
});
