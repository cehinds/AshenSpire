// The reference run behind a trigger's text preview always uses a class the project kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    existsSync,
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
import {
    fileURLToPath,
    pathToFileURL,
} from 'node:url';
import fixture from './fixtures/project-trigger-preview.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

function snapshotPath()
{
    const candidates = [
        process.env[fixture.snapshotEnv],
        ...fixture.snapshotPaths.map((path) => resolve(ROOT, path)),
    ];

    return candidates.find((path) => path && existsSync(path));
}

function copyTree(from, to)
{
    for (const folder of fixture.copyFolders)
    {
        if (existsSync(join(from, folder)))
        {
            cpSync(join(from, folder), join(to, folder), { recursive: true });
        }
    }
}

function builtTree(folders)
{
    const tempDir = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    copyTree(ROOT, tempDir);
    for (const subfolder of fixture.overlaySubfolders)
    {
        copyTree(join(folders.base, subfolder), tempDir);
    }

    return tempDir;
}

async function loadModules(tempDir)
{
    const entries = await Promise.all(Object.entries(fixture.modules).map(async ([name, path]) =>
    {
        return [name, await import(pathToFileURL(join(tempDir, path)).href)];
    }));

    return Object.fromEntries(entries);
}

function registriesFor(modules, profileId)
{
    const profile = modules.profile.resolveGameProfile(profileId);
    const authored = modules.profile.applyGameProfileToContent(modules.content.contentBundle, profile);

    return modules.profile.bindGameProfileRegistries(
        modules.registries.createRegistries(authored),
        profile,
    );
}

const snapshot = snapshotPath();

test(fixture.title, { skip: !snapshot, timeout: fixture.timeoutMs }, async () =>
{
    globalThis.location ??= fixture.location;
    const payload = JSON.parse(readFileSync(snapshot, fixture.encoding)).snapshot;
    const folders = OverlayFolders(ROOT, fixture.projectId);
    let tempDir = null;
    try
    {
        await BuildProjectOverlay({
            root: ROOT,
            projectId: fixture.projectId,
            payload,
        });
        tempDir = builtTree(folders);
        const modules = await loadModules(tempDir);
        const choices = [
            {},
            ...fixture.profileIds.map((profileId) =>
            {
                return { registries: registriesFor(modules, profileId) };
            }),
        ];
        for (const options of choices)
        {
            assert.doesNotThrow(() =>
            {
                modules.projection.ProjectEffectsLikeCard(fixture.card, fixture.effects, options);
            });
        }
    }
    finally
    {
        if (tempDir)
        {
            rmSync(tempDir, { recursive: true, force: true });
        }
    }
});
