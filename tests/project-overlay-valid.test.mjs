// A project that removes records builds an overlay the game's content validation accepts: what a
// removed class, character, card or event named is removed with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-valid.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

async function validationErrors(projectId, payload)
{
    const folders = OverlayFolders(ROOT, projectId);
    try
    {
        await BuildProjectOverlay({ root: ROOT, projectId, payload });
        const run = spawnSync(process.execPath, [fixture.validateTool, folders.base], {
            cwd: ROOT,
            encoding: fixture.encoding,
            maxBuffer: Number.MAX_SAFE_INTEGER,
        });
        assert.equal(run.status, 0, run.stderr);
        return JSON.parse(run.stdout);
    }
    finally
    {
        rmSync(folders.base, { recursive: true, force: true });
    }
}

test(fixture.names.fixture, async () =>
{
    const errors = await validationErrors(fixture.fixtureProjectId, fixture.fixturePayload);
    assert.deepEqual(errors, []);
});

test(fixture.names.template, async () =>
{
    const {
        projectId,
        file,
        entry,
        errorPathPrefix,
    } = fixture.templateRelic;
    const relics = JSON.parse(readFileSync(join(ROOT, file), fixture.encoding));
    const text = JSON.stringify([...relics, entry]);
    const payload = { ...fixture.fixturePayload, gameContent: { [file]: text } };
    const errors = await validationErrors(projectId, payload);
    const relicErrors = errors.filter((error) => error.path.startsWith(errorPathPrefix));
    assert.deepEqual(relicErrors, []);
});

test(fixture.names.snapshot, async (context) =>
{
    const path = join(ROOT, fixture.snapshotFile);
    if (!existsSync(path))
    {
        context.skip(fixture.snapshotSkip);
        return;
    }
    const { snapshot } = JSON.parse(readFileSync(path, fixture.encoding));
    const payload = {};
    for (const field of fixture.overlayFields.filter((name) => name in snapshot))
    {
        payload[field] = snapshot[field];
    }
    const errors = await validationErrors(fixture.snapshotProjectId, payload);
    const dangling = errors.filter((error) => fixture.danglingMessages
        .some((words) => error.msg.includes(words)));
    assert.deepEqual(dangling.map((error) => [error.path, error.msg].join(fixture.errorJoin)), []);
});
