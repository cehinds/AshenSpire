// A project can draft any file Studio's Game rules sections and settings write; the overlay's
// allowed roots must accept each one, so a project overlay never fails on a path Studio made.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    readdirSync,
    readFileSync,
} from 'node:fs';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-draftable.json' with { type: 'json' };
import {
    ExpandGameTokens,
    OverlayConfig,
} from '../tools/project-overlay-config.mjs';
import { ParseKeyedPath } from '../tools/score-studio/contentEditor/keyedPath.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const config = OverlayConfig();

function sectionFiles()
{
    const folder = join(ROOT, fixture.sectionsFolder);
    const found = new Set();
    const walk = (node) =>
    {
        if (Array.isArray(node))
        {
            node.forEach(walk);
            return;
        }
        if (!node || typeof node !== fixture.objectType)
        {
            return;
        }
        for (const [key, value] of Object.entries(node))
        {
            const isFile = fixture.fileKeys.includes(key) && typeof value === fixture.stringType;
            if (isFile && value.includes(fixture.gameToken))
            {
                found.add(ExpandGameTokens(value, config.gameId));
                continue;
            }
            walk(value);
        }
    };
    for (const name of readdirSync(folder).filter((file) => file.endsWith(fixture.sectionsExtension)))
    {
        walk(JSON.parse(readFileSync(join(folder, name), fixture.encoding)));
    }
    return [...found];
}

function isAllowed(path)
{
    const { file } = ParseKeyedPath(path);
    return config.allowedDraftRoots.some((root) => file.startsWith(root.prefix));
}

test(fixture.names.sections, () =>
{
    const files = sectionFiles();
    assert.ok(files.length > 0);
    for (const file of files)
    {
        assert.ok(isAllowed(file), file);
    }
});

test(fixture.names.extras, () =>
{
    for (const path of fixture.extraDrafts)
    {
        assert.ok(isAllowed(ExpandGameTokens(path, config.gameId)), path);
    }
});

test(fixture.names.snapshot, (context) =>
{
    const path = join(ROOT, fixture.snapshotFile);
    if (!existsSync(path))
    {
        context.skip(fixture.snapshotSkip);
        return;
    }
    const parsed = JSON.parse(readFileSync(path, fixture.encoding));
    const [field, drafts] = fixture.snapshotFields;
    for (const draftPath of Object.keys(parsed[field][drafts] ?? {}))
    {
        assert.ok(isAllowed(draftPath), draftPath);
    }
});
