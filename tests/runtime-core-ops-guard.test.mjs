// tests/runtime-core-ops-guard.test.mjs - core op names name no game (MG-F2.1 AC3).
// Words come from tools/separation-guard.json and every module.json; data in the fixture.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/runtime-core-ops.json' with { type: 'json' };
import catalog from '../engine/runtime/coreOps.json' with { type: 'json' };
import legacyCatalog from '../engine/runtime/ops.json' with { type: 'json' };
import { BuildMatchers } from '../tools/separation-guard.mjs';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    fixture.repoRootFromTests,
);
const NAME = fixture.testName;
const MODULES = fixture.modules;
const CORE_NAMES = Object.keys(catalog.ops);

function readJson(path)
{
    return JSON.parse(readFileSync(path, fixture.fileEncoding));
}

function manifestPaths(folder)
{
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    {
        const path = join(folder, entry.name);

        if (entry.isDirectory())
        {
            return MODULES.skipFolders.includes(entry.name)
                ? []
                : manifestPaths(path);
        }

        return entry.name === MODULES.manifest
            ? [path]
            : [];
    });
}

// A record key may name a file beside module.json (module ops); its record is that file's.
function recordOf(manifestPath, held, key)
{
    if (typeof held !== typeof key)
    {
        return held ?? {};
    }

    return readJson(join(
        dirname(manifestPath),
        held,
    ))[key];
}

function moduleWords(manifestPath)
{
    const manifest = readJson(manifestPath);
    const listed = MODULES.listKeys.flatMap((key) =>
    {
        return manifest[key] ?? [];
    });
    const recorded = MODULES.recordKeys.flatMap((key) =>
    {
        return Object.keys(recordOf(
            manifestPath,
            manifest[key],
            key,
        ));
    });

    return [manifest[MODULES.idKey], ...listed, ...recorded];
}

function moduleVocabulary()
{
    const manifests = MODULES.roots.flatMap((root) =>
    {
        return manifestPaths(join(ROOT, root));
    });
    const words = manifests.flatMap((path) =>
    {
        return moduleWords(path);
    });

    return new Set(words.map((word) =>
    {
        return String(word).toLowerCase();
    }));
}

function hits(patterns, text)
{
    return patterns.filter(Boolean).some((pattern) =>
    {
        return text.match(pattern) !== null;
    });
}

test(NAME.guardWords, () =>
{
    const config = readJson(join(ROOT, fixture.separationGuard));
    const matchers = BuildMatchers(config, ROOT);

    CORE_NAMES.forEach((name) =>
    {
        assert.equal(hits(matchers.words, name), false, name);
        assert.equal(hits(matchers.kinds, name), false, name);
        assert.equal(hits([matchers.ids], JSON.stringify(name)), false, name);
    });
});

test(NAME.guardModules, () =>
{
    const vocabulary = moduleVocabulary();

    assert.ok(vocabulary.size > 0);
    CORE_NAMES.forEach((name) =>
    {
        assert.equal(vocabulary.has(name.toLowerCase()), false, name);
    });
});

test(NAME.guardLegacy, () =>
{
    CORE_NAMES.forEach((name) =>
    {
        assert.equal(Object.hasOwn(legacyCatalog.ops, name), false, name);
    });
});
