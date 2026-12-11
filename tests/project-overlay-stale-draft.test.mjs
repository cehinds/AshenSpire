// A project's draft of a rules block was made against an older game. The overlay lays the project's
// own changes over the game as it is now, so a section the game added since still reaches Studio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-stale-draft.json' with { type: 'json' };
import {
    ExpandGameTokens,
    OverlayConfig,
    OverlayFolders,
} from '../tools/project-overlay-config.mjs';
import { CopyShadowSource } from '../tools/lib/overlaySource.mjs';
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { ReadKeyedFileText } from '../tools/lib/gameSettings.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const config = OverlayConfig();
const keyedPath = ExpandGameTokens(fixture.file, config.gameId) + fixture.keySeparator + fixture.key;

function current()
{
    return JSON.parse(ReadKeyedFileText(ROOT, keyedPath));
}

function olderGame()
{
    const block = structuredClone(current());
    delete block[fixture.gained];
    return block;
}

function stepWithOut(root, step, folders)
{
    mkdirSync(folders.out, { recursive: true });
    return Promise.resolve(null);
}

async function overlayWith(payload)
{
    const tempRoot = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    try
    {
        CopyShadowSource(ROOT, config.shadowPrefixes, tempRoot);
        await BuildProjectOverlay({
            root: tempRoot,
            projectId: fixture.projectId,
            payload,
            runStep: stepWithOut,
        });
        const { source } = OverlayFolders(tempRoot, fixture.projectId);
        return JSON.parse(ReadKeyedFileText(source, keyedPath));
    }
    finally
    {
        rmSync(tempRoot, { recursive: true, force: true });
    }
}

function draftOf(block, bases = true)
{
    return {
        gameContent: { [keyedPath]: JSON.stringify(block) },
        ...(bases
            ? { gameContentBases: { [keyedPath]: JSON.stringify(olderGame()) } }
            : {}),
    };
}

test(fixture.names.gained, async () =>
{
    const result = await overlayWith(draftOf(olderGame()));
    assert.deepEqual(result[fixture.gained], current()[fixture.gained]);
});

test(fixture.names.mine, async () =>
{
    const { section, field, value } = fixture.changed;
    const draft = olderGame();
    draft[section][field] = value;
    const result = await overlayWith(draftOf(draft));
    assert.equal(result[section][field], value);
    assert.deepEqual(result[fixture.gained], current()[fixture.gained]);
});

test(fixture.names.removed, async () =>
{
    const draft = olderGame();
    delete draft[fixture.removed];
    const result = await overlayWith(draftOf(draft));
    assert.equal(Object.hasOwn(result, fixture.removed), false);
});

test(fixture.names.noBase, async () =>
{
    const result = await overlayWith(draftOf(olderGame(), false));
    assert.deepEqual(result[fixture.gained], current()[fixture.gained]);
});

test(fixture.names.measure, async () =>
{
    const result = await overlayWith(draftOf(olderGame()));
    for (const key of Object.keys(current()))
    {
        assert.equal(Object.hasOwn(result, key), true, key);
    }
});
