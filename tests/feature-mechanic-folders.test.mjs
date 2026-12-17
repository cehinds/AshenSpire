// Each feature's engine/mechanics folder is the one tools/mechanics-generate.mjs plans from its
// feature file, and a folder whose feature is gone would be deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import { IsFeatureManifest, PlanFeatureFolders } from '../tools/lib/featureMechanicFolders.mjs';
import { GameContentDir } from '../tools/lib/gamePaths.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MECHANICS_DIR = join(ROOT, 'engine', 'mechanics');
const MANIFEST_FILE = 'mechanic.json';
const LINE_ENDINGS = /\r\n/g;
const loaded = LoadFeatureCatalog(GameContentDir(ROOT));
const plan = PlanFeatureFolders(loaded);

function diskText(slug, name)
{
    return readFileSync(join(MECHANICS_DIR, slug, name), 'utf8').replace(LINE_ENDINGS, '\n');
}

test('every feature has one generated folder that matches its plan', () =>
{
    assert.equal(plan.length, Object.keys(loaded.catalog.features).length);
    for (const folder of plan)
    {
        for (const [name, text] of Object.entries(folder.files))
        {
            assert.equal(diskText(folder.slug, name), text, `${folder.slug}/${name}`);
        }
    }
});

test('a generated folder names its feature, so removing the feature deletes it', () =>
{
    for (const folder of plan)
    {
        const manifest = JSON.parse(diskText(folder.slug, MANIFEST_FILE));
        assert.ok(IsFeatureManifest(manifest), folder.slug);
        assert.equal(manifest.feature, folder.featureId);
    }
});

test('the guide lists each rule in plain words', () =>
{
    const ward = plan.find(folder => folder.featureId === 'ward');
    const sentence = loaded.catalog.parent.events.damageTaken;
    assert.ok(ward.files['guide.md'].includes(sentence));
});
