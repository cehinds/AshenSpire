// A project enemy that lists no weakness gets the stock default only while its feature is on.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    readFileSync,
    rmSync,
} from 'node:fs';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-default-weakness.json' with { type: 'json' };
import deck from './fixtures/project-overlay-deck.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

function payloadWith(gameContent)
{
    return {
        ...deck.payload,
        gameContent,
    };
}

async function enemyRow(payload)
{
    await BuildProjectOverlay({ root: ROOT, projectId: fixture.projectId, payload });
    const folders = OverlayFolders(ROOT, fixture.projectId);
    try
    {
        const file = join(folders.source, fixture.gameFolder, deck.enemyActFile);
        const rows = JSON.parse(readFileSync(file, fixture.encoding));
        return rows.find((candidate) => candidate.id === deck.enemy);
    }
    finally
    {
        rmSync(folders.base, { recursive: true, force: true });
    }
}

test(fixture.titles.on, async () =>
{
    const row = await enemyRow(payloadWith({}));
    assert.ok(row[fixture.weaknessKey].length > 0);
});

test(fixture.titles.off, async () =>
{
    const text = JSON.stringify(fixture.off, null, fixture.jsonIndent);
    const row = await enemyRow(payloadWith({ [fixture.gameFile]: text }));
    assert.equal(Object.hasOwn(row, fixture.weaknessKey), false);
});
