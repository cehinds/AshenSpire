// The owner's case: only the main menu and the combat scenario on, everything else off, opening
// one fight. The project snapshot is read-only input; its overlay is built in a scratch folder
// under the repository and removed. Values are in tests/fixtures/game-features/acceptance.json.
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
import fixture from './fixtures/game-features/acceptance.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';
import {
    WithModeSetting,
    WithStartMode,
} from '../engine/core/features/featureEdit.js';
import { WithFeatureSwitched } from '../engine/core/features/featureState.js';
import {
    ReadText,
    REGISTRY,
    realGame,
    WORDS,
} from './helpers/gameFeaturesFixture.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const { keys } = WORDS;

function snapshotPath()
{
    const fromEnv = process.env[fixture.snapshotEnv];
    const candidates = [
        fromEnv,
        ...fixture.snapshotPaths.map((path) => join(ROOT, path)),
    ];

    return candidates.find((path) => path && existsSync(path));
}

function textOf(game)
{
    return JSON.stringify(game, null, fixture.jsonIndent) + fixture.trailer;
}

function switchableIds()
{
    return REGISTRY.features
        .filter((feature) => !feature.locked && !fixture.keepOn.includes(feature.id))
        .map((feature) => feature.id);
}

function onlyMenuAndCombat(game)
{
    const off = switchableIds().reduce((current, id) =>
    {
        return WithFeatureSwitched(REGISTRY, current, id, false);
    }, game);
    const mode = WithStartMode(REGISTRY, off, fixture.startMode);
    const settings = Object.entries(fixture.fight);

    return settings.reduce((current, [settingId, value]) =>
    {
        return WithModeSetting(REGISTRY, current, fixture.startMode, settingId, value);
    }, mode);
}

test(fixture.titles.roundTrip, () =>
{
    const stock = realGame();
    const stockText = ReadText(WORDS.paths.game);
    const off = switchableIds().reduce((current, id) =>
    {
        return WithFeatureSwitched(REGISTRY, current, id, false);
    }, stock);
    assert.notEqual(textOf(off), stockText);
    const back = switchableIds().reduce((current, id) =>
    {
        return WithFeatureSwitched(REGISTRY, current, id, true);
    }, off);
    assert.equal(textOf(back), stockText);
    assert.equal(keys.features in back, false);
});

const snapshot = snapshotPath();

test(fixture.titles.overlay, { skip: snapshot ? false : fixture.titles.skip }, async () =>
{
    const project = JSON.parse(readFileSync(snapshot, fixture.encoding)).snapshot;
    const payload = {
        ...project,
        gameContent: {
            ...project.gameContent,
            [fixture.gameFile]: textOf(onlyMenuAndCombat(realGame())),
        },
    };
    const folders = OverlayFolders(ROOT, fixture.projectId);
    try
    {
        await BuildProjectOverlay({
            root: ROOT,
            projectId: fixture.projectId,
            payload,
        });
        const run = spawnSync(
            process.execPath,
            [fixture.validateTool, folders.base],
            {
                cwd: ROOT,
                encoding: fixture.encoding,
            },
        );
        assert.equal(run.status, 0, run.stderr);
        assert.deepEqual(JSON.parse(run.stdout), []);
    }
    finally
    {
        rmSync(folders.base, { recursive: true, force: true });
        rmSync(folders.next, { recursive: true, force: true });
        rmSync(folders.old, { recursive: true, force: true });
    }
});
