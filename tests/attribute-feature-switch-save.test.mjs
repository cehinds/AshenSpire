// The attribute Studio may write an allow-listed feature switch, and nothing else of that file.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
} from 'node:path';
import fixture from './fixtures/attribute-feature-switch-save.json' with { type: 'json' };
import {
    GetPathBundleMap,
    PATH_BUNDLE_KEYS,
} from '../src/model/pathRegistry.js';
import {
    ReadAttributeStudioConfig,
    SaveAttributeStudioConfig,
} from '../tools/attribute-migrate.mjs';

const REPO_ROOT = dirname(import.meta.dirname);
const switchPaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeFeatureSwitches);
const studioPaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeStudio);
const switchPath = switchPaths[fixture.featureId];

function copyFile(root, relPath)
{
    const target = join(root, relPath);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(REPO_ROOT, relPath), target);
}

function withRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    [...Object.values(switchPaths), ...Object.values(studioPaths)].forEach(
        relPath => copyFile(root, relPath),
    );
    try
    {
        run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

function textOf(root)
{
    return readFileSync(join(root, switchPath), fixture.encoding);
}

function save(root, switches, extra = {})
{
    return SaveAttributeStudioConfig(
        root,
        {
            ...extra,
            [fixture.payloadKey]: switches,
        },
        { rebuild: false },
    );
}

test(fixture.titles.flip, () =>
{
    withRoot(root =>
    {
        const before = textOf(root);
        const current = JSON.parse(before).enabled;
        const result = save(root, { [fixture.featureId]: !current });
        assert.deepEqual(result.written, [switchPath]);
        const beforeLines = before.split(fixture.lineBreak);
        const changed = textOf(root).split(fixture.lineBreak).filter((line, index) => (
            line !== beforeLines[index]
        ));
        assert.equal(changed.length, 1);
        assert.equal(JSON.parse(textOf(root)).enabled, !current);
    });
});

test(fixture.titles.same, () =>
{
    withRoot(root =>
    {
        const current = JSON.parse(textOf(root)).enabled;
        const result = save(root, { [fixture.featureId]: current });
        assert.deepEqual(result.written, []);
    });
});

for (const [title, switches] of [
    [
        fixture.titles.unknown,
        { [fixture.unknownFeatureId]: true },
    ],
    [
        fixture.titles.notBoolean,
        { [fixture.featureId]: fixture.notBooleanValue },
    ],
])
{
    test(title, () =>
    {
        withRoot(root =>
        {
            const before = textOf(root);
            const decoyPath = studioPaths[fixture.decoyKey];
            const decoyBefore = readFileSync(join(root, decoyPath), fixture.encoding);
            assert.throws(() => save(root, switches, { [fixture.decoyKey]: fixture.decoyValue }));
            assert.equal(textOf(root), before);
            assert.equal(readFileSync(join(root, decoyPath), fixture.encoding), decoyBefore);
        });
    });
}

test(fixture.titles.read, () =>
{
    withRoot(root =>
    {
        const config = ReadAttributeStudioConfig(root);
        assert.deepEqual(Object.keys(config.featureSwitches), Object.keys(switchPaths));
        assert.equal(config.featureSwitches[fixture.featureId], JSON.parse(textOf(root)).enabled);
        assert.ok(existsSync(join(root, switchPath)));
    });
});
