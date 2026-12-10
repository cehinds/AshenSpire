// tests/balance-merge-equivalence.test.mjs - the 50 balance files merged into per-module
// settings files without changing a value. Digests and names are data in
// tests/fixtures/balance-merge-equivalence.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/balance-merge-equivalence.json' with { type: 'json' };
import { ModuleForStem, ReadSettingsMap, ReadSettingsSources } from '../tools/lib/gameSettings.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.repoRootFromTests);
const CONTENT_DIR = join(ROOT, ...fixture.oldFolder.split(fixture.pathSeparator));
const STEMS = Object.keys(fixture.digests);
const { testNames } = fixture;

function digestOf(value)
{
    return createHash(fixture.algorithm).update(JSON.stringify(value)).digest(
        fixture.digestEncoding,
    );
}

const SOURCES = ReadSettingsSources(ROOT, CONTENT_DIR);

test(testNames.digests, () =>
{
    for (const source of SOURCES)
    {
        assert.equal(
            digestOf(source.data),
            fixture.digests[source.name],
            source.file,
        );
    }
});

test(testNames.count, () =>
{
    assert.equal(STEMS.length, fixture.expectedCount);
    assert.equal(SOURCES.length, fixture.expectedCount);
});

test(testNames.once, () =>
{
    const mapped = Object.values(ReadSettingsMap(ROOT).modules).flat();
    assert.equal(new Set(mapped).size, mapped.length);
    assert.deepEqual([...mapped].sort(), [...STEMS].sort());
    for (const stem of STEMS)
    {
        assert.notEqual(
            ModuleForStem(stem, ROOT),
            undefined,
            stem,
        );
    }
});

test(testNames.files, () =>
{
    const map = ReadSettingsMap(ROOT);
    for (const module of Object.keys(map.modules))
    {
        assert.ok(
            existsSync(
                join(
                    CONTENT_DIR,
                    fixture.settingsFolder,
                    `${module}${fixture.moduleSuffix}`,
                ),
            ),
            module,
        );
        assert.ok(
            existsSync(join(
                ROOT,
                map.schemaFolder,
                `${module}${fixture.schemaSuffix}`,
            )),
            module,
        );
    }
    const oldFiles = readdirSync(CONTENT_DIR)
        .filter((name) =>
            name.startsWith(fixture.oldPrefix) && name.endsWith(fixture.moduleSuffix)
        );
    assert.deepEqual(oldFiles, []);
});

test(testNames.schemas, () =>
{
    assert.doesNotThrow(() => ReadSettingsSources(ROOT, CONTENT_DIR));
});
