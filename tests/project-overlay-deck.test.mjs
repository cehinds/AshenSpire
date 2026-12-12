// A project character's opening deck is the deck assigned to its record, with the copies the deck
// states; a record with no deck keeps the class's stock deck.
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
import fixture from './fixtures/project-overlay-deck.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';
import { EffectiveRules } from '../tools/score-studio/deckRules.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

async function inBuild(payload, check)
{
    await BuildProjectOverlay({ root: ROOT, projectId: fixture.projectId, payload });
    const folders = OverlayFolders(ROOT, fixture.projectId);
    const read = (file) => readFileSync(
        join(folders.source, fixture.gameFolder, file),
        fixture.encoding,
    );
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

function classDecks(read)
{
    return JSON.parse(read(fixture.deckFile))[fixture.classDecksKey];
}

test(fixture.names.assigned, async () =>
{
    await inBuild(fixture.payload, (read) =>
    {
        const rows = classDecks(read)[fixture.players.assigned];
        assert.deepEqual(rows, fixture.expected.assigned);
    });
});

test(fixture.names.rules, async () =>
{
    const rules = EffectiveRules({});
    const over = fixture.expected.assigned.filter((row) => row.copies > rules.maxCopies);
    assert.ok(over.length, fixture.names.rulesSetup);
    await inBuild(fixture.payload, (read) =>
    {
        const rows = classDecks(read)[fixture.players.assigned];
        assert.deepEqual(rows, fixture.expected.assigned);
    });
});

test(fixture.names.unassigned, async () =>
{
    await inBuild(fixture.payload, (read) =>
    {
        const decks = classDecks(read);
        assert.notDeepEqual(decks[fixture.players.unassigned], fixture.expected.assigned);
        assert.ok(!decks[fixture.players.unassigned]?.some((row) => row.copies === fixture.unassignedCopiesNever));
    });
});

test(fixture.names.enemy, async () =>
{
    await inBuild(fixture.payload, (read) =>
    {
        const rows = JSON.parse(read(fixture.enemyActFile));
        const row = rows.find((candidate) => candidate.id === fixture.enemy);
        const cardIds = Object.values(row.moveSources).map((source) => source.cardId);
        assert.deepEqual(cardIds, fixture.expected.enemyCards);
    });
});
