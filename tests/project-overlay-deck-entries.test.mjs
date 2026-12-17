// A character's deployed deck holds every entry its Studio deck shows, and never a card whose
// category bars decks.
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
import fixture from './fixtures/project-overlay-deck-entries.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

async function inBuild(check)
{
    await BuildProjectOverlay({
        root: ROOT,
        projectId: fixture.projectId,
        payload: fixture.payload,
    });
    const folders = OverlayFolders(ROOT, fixture.projectId);
    const read = (file) => JSON.parse(readFileSync(
        join(folders.source, fixture.gameFolder, file),
        fixture.encoding,
    ));
    try
    {
        check(read);
    }
    finally
    {
        rmSync(folders.base, { recursive: true, force: true });
        rmSync(folders.next, { recursive: true, force: true });
        rmSync(folders.old, { recursive: true, force: true });
    }
}

test(fixture.names.entries, async () =>
{
    await inBuild((read) =>
    {
        const rows = read(fixture.deckFile)[fixture.classDecksKey][fixture.characterId];
        assert.deepEqual(rows, fixture.expected.rows);
    });
});

test(fixture.names.barred, async () =>
{
    await inBuild((read) =>
    {
        const rows = read(fixture.deckFile)[fixture.classDecksKey][fixture.characterId];
        assert.ok(!rows.some((row) => row.card === fixture.barredCard));
    });
});

test(fixture.names.sheet, async () =>
{
    await inBuild((read) =>
    {
        const deck = read(fixture.sheetFile).deck;
        const size = deck.reduce((total, row) => total + row.copies, 0);
        assert.deepEqual(deck, fixture.expected.rows);
        assert.equal(size, fixture.expected.deckSize);
    });
});
