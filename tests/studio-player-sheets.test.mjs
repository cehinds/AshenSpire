// A player character authored in Studio is written as the stock sheets are: the same keys, typed
// references, and key order; only the project's own player characters are written.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/studio-player-sheets.json' with { type: 'json' };
import {
    AuthoredPlayers,
    ClassRowOf,
    StudioPlayerSheet,
} from '../tools/lib/studio-player-sheets.mjs';
import { PLAYER_SHEET_KEYS } from '../tools/lib/player-sheets.mjs';
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

function buildSheet()
{
    return StudioPlayerSheet(fixture.record, fixture.classRows[0], {
        words: fixture.words,
        special: fixture.special,
        gearIds: new Set(fixture.gearIds),
        classTag: fixture.classTag,
        order: fixture.order,
    });
}

test(fixture.names.sheet, () =>
{
    assert.deepEqual(buildSheet(), fixture.expected);
});

test(fixture.names.keys, () =>
{
    for (const key of Object.keys(buildSheet()))
    {
        assert.ok(PLAYER_SHEET_KEYS.includes(key), key);
    }
});

test(fixture.names.authored, () =>
{
    const records = [fixture.record, ...fixture.others];
    assert.deepEqual(AuthoredPlayers(records, fixture.playerTag), [fixture.record]);
});

test(fixture.names.classRow, () =>
{
    const byId = ClassRowOf(fixture.record, fixture.classRows, []);
    assert.equal(byId.id, fixture.classRows[0].id);
    const named = { classId: fixture.customClasses[0].id };
    const byName = ClassRowOf(named, fixture.classRows, fixture.customClasses);
    assert.equal(byName.id, fixture.classRows[0].id);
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
    const { from, to } = fixture.snapshotRename;
    const payload = {};
    for (const field of fixture.overlayFields.filter((name) => name in snapshot))
    {
        payload[field] = JSON.parse(JSON.stringify(snapshot[field]));
    }
    for (const record of payload.characterOverrides.filter((entry) => entry.id === from))
    {
        record.id = to;
    }
    try
    {
        await BuildProjectOverlay({ root: ROOT, projectId: fixture.projectId, payload });
        const source = OverlayFolders(ROOT, fixture.projectId).source;
        assert.ok(existsSync(join(source, ...fixture.sheetPath.split(fixture.pathSeparator))));
    }
    finally
    {
        rmSync(OverlayFolders(ROOT, fixture.projectId).base, { recursive: true, force: true });
    }
});
