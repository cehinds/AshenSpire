// The attribute document: how it is named, built, read back and kept in the preset folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    mkdirSync,
    mkdtempSync,
    existsSync,
    writeFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
} from 'node:path';
import fixture from './fixtures/attribute-transfer.json' with { type: 'json' };
import {
    GetPathBundleMap,
    GetRepoFolder,
    PATH_BUNDLE_KEYS,
    REPO_FOLDER_KEYS,
} from '../src/model/pathRegistry.js';
import {
    ListAttributePresets,
    ReadAttributePreset,
    ReadAttributeStudioConfig,
    SaveAttributePreset,
} from '../tools/attribute-migrate.mjs';
import {
    AttributesDocument,
    AttributesFileName,
    AttributesSlug,
    ReadAttributesDocument,
} from '../tools/score-studio/studio/attributeTransfer.js';

const REPO_ROOT = dirname(import.meta.dirname);
const studioPaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeStudio);
const featurePaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeFeatureSwitches);

function shippedState()
{
    return ReadAttributeStudioConfig(REPO_ROOT);
}

function freshDocument()
{
    return structuredClone(AttributesDocument(shippedState()));
}

function withRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    [...Object.values(studioPaths), ...Object.values(featurePaths)].forEach(relPath =>
    {
        const target = join(root, relPath);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(join(REPO_ROOT, relPath), target);
    });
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

test(fixture.titles.slugs, () =>
{
    for (const entry of fixture.slugs)
    {
        assert.equal(AttributesSlug(entry.name), entry.slug, entry.name);
    }
});

test(fixture.titles.fileName, () =>
{
    assert.equal(AttributesFileName(fixture.fileName.name), fixture.fileName.expected);
});

test(fixture.titles.roundTrip, () =>
{
    const document = freshDocument();
    const read = ReadAttributesDocument(JSON.parse(JSON.stringify(document)));
    assert.equal(read.problem, undefined, read.detail);
    assert.deepEqual(read.data.attributes, document.attributes);
    assert.deepEqual(read.data.derivedStatRules, document.derivedStatRules);
    assert.deepEqual(read.data.featureSwitches, document.featureSwitches);
});

for (const refusal of fixture.refusals)
{
    test(fixture.titles.refuses.replace(fixture.titleToken, refusal.title), () =>
    {
        const value = Object.hasOwn(refusal, fixture.valueField)
            ? refusal.value
            : {
                ...freshDocument(),
                ...refusal.patch,
            };
        assert.equal(ReadAttributesDocument(value).problem, refusal.problem);
    });
}

test(fixture.titles.invalid, () =>
{
    const document = freshDocument();
    const { id, field, value } = fixture.badRule;
    document.derivedStatRules.rules[id][field] = value;
    const read = ReadAttributesDocument(document);
    assert.equal(read.problem, fixture.invalidProblem);
    assert.ok(read.detail.includes([fixture.rulesWord, id, field].join(fixture.pathJoin)));
});

test(fixture.titles.presets, () =>
{
    withRoot(root =>
    {
        const document = freshDocument();
        const saved = SaveAttributePreset(root, {
            name: fixture.presetName,
            document,
        });
        assert.equal(saved.slug, AttributesSlug(fixture.presetName));
        assert.deepEqual(ListAttributePresets(root).presets, [
            {
                slug: saved.slug,
                name: fixture.presetName,
            },
        ]);
        const read = ReadAttributePreset(root, saved.slug).document;
        assert.deepEqual(read.attributes, document.attributes);
        for (const slug of fixture.badSlugs)
        {
            assert.throws(() => ReadAttributePreset(root, slug), slug);
        }
    });
});

test(fixture.titles.unsafeSave, () =>
{
    withRoot(root =>
    {
        const document = freshDocument();
        document.schema = fixture.otherSchema;
        assert.throws(() => SaveAttributePreset(root, {
            name: fixture.presetName,
            document,
        }));
        assert.deepEqual(ListAttributePresets(root).presets, []);
        assert.ok(!existsSync(join(root, GetRepoFolder(REPO_FOLDER_KEYS.attributePresetsDir))));
    });
});

test(fixture.titles.corrupt, () =>
{
    withRoot(root =>
    {
        SaveAttributePreset(root, {
            name: fixture.presetName,
            document: freshDocument(),
        });
        const folder = join(root, GetRepoFolder(REPO_FOLDER_KEYS.attributePresetsDir));
        writeFileSync(join(folder, fixture.corruptFile), fixture.corruptText);
        const listed = ListAttributePresets(root);
        assert.deepEqual(listed.presets.map(preset => preset.name), [fixture.presetName]);
        assert.deepEqual(listed.skipped.map(entry => entry.file), [fixture.corruptFile]);
    });
});

test(fixture.titles.overwrite, () =>
{
    withRoot(root =>
    {
        const entry = {
            name: fixture.presetName,
            document: freshDocument(),
        };
        SaveAttributePreset(root, entry);
        assert.throws(() => SaveAttributePreset(root, entry), /already saved/);
        assert.deepEqual(
            SaveAttributePreset(root, {
                ...entry,
                overwrite: true,
            }).slug,
            AttributesSlug(fixture.presetName),
        );
    });
});
