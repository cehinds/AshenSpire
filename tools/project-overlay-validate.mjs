#!/usr/bin/env node
// Runs the game's content validation on a built project overlay and prints the errors as JSON.
//   node tools/project-overlay-validate.mjs <overlay folder>
import {
    cpSync,
    existsSync,
    mkdtempSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
    OverlayRegistry,
    OverlayWords,
} from './project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), OverlayWords.parentStep);
const settings = OverlayRegistry.validate;

function copyInto(from, to)
{
    if (existsSync(from))
    {
        cpSync(from, to, { recursive: true });
    }
}

function layTree(overlayFolder, tempDir)
{
    for (const folder of settings.repoFolders)
    {
        copyInto(join(ROOT, folder), join(tempDir, folder));
    }
    for (const base of [settings.overlayOut, settings.overlaySource])
    {
        for (const folder of [...settings.repoFolders, settings.gameFolder])
        {
            copyInto(join(overlayFolder, base, folder), join(tempDir, folder));
        }
    }
}

const overlayFolder = resolve(process.argv[settings.argumentIndex] ?? OverlayWords.emptyText);
const tempDir = mkdtempSync(join(tmpdir(), settings.tempPrefix));
try
{
    layTree(overlayFolder, tempDir);
    const content = await import(pathToFileURL(join(tempDir, settings.contentEntry)).href);
    const model = await import(pathToFileURL(join(tempDir, settings.validateEntry)).href);
    const profiles = await import(pathToFileURL(join(tempDir, settings.profileEntry)).href);
    const profile = profiles.resolveGameProfile(settings.profileId);
    const authored = profiles.applyGameProfileToContent(content.contentBundle, profile);
    const result = model.validateContent(authored);
    process.stdout.write(JSON.stringify(result.errors));
}
finally
{
    rmSync(tempDir, { recursive: true, force: true });
}
