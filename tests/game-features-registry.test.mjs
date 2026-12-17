// The features registry (games/ashenspire/content/gameFeatures.json): every entry names things that
// exist, every module and scene belongs to a feature, and the survey doc lists every feature.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    readdirSync,
} from 'node:fs';
import {
    FileUrl,
    ReadJson,
    ReadText,
    REGISTRY,
    sectionIds,
    WORDS,
} from './helpers/gameFeaturesFixture.mjs';

const NOTE_KEY = Symbol.for(WORDS.noteSymbol);
const { keys, paths } = WORDS;
const game = ReadJson(paths.game);
const features = REGISTRY.features;

function claimed(key)
{
    return features.flatMap((feature) =>
    {
        return feature[key];
    });
}

test(WORDS.titles.registry1, () =>
{
    const ids = features.map((feature) =>
    {
        return feature.id;
    });
    assert.equal(new Set(ids).size, ids.length);
    for (const feature of features)
    {
        for (const required of feature.requires)
        {
            assert.ok(ids.includes(required), feature.id);
        }
    }
});

test(WORDS.titles.registry2, () =>
{
    for (const feature of features)
    {
        assert.ok(feature.name, feature.id);
        assert.ok(feature[NOTE_KEY], feature.id);
        assert.ok(!feature[NOTE_KEY].includes(WORDS.newline), feature.id);
    }
});

test(WORDS.titles.registry3, () =>
{
    const sceneIds = Object.keys(game.scenes);
    for (const sceneId of claimed(keys.scenes))
    {
        assert.ok(sceneIds.includes(sceneId), sceneId);
    }
    for (const sceneId of sceneIds)
    {
        assert.ok(claimed(keys.scenes).includes(sceneId), sceneId);
    }
});

test(WORDS.titles.registry4, () =>
{
    for (const key of claimed(keys.transitions))
    {
        const [sceneId, name] = key.split(WORDS.dot);
        assert.ok(game.scenes[sceneId]?.transitions?.[name], key);
    }
});

test(WORDS.titles.registry5, () =>
{
    for (const feature of features)
    {
        for (const [sceneId, name] of Object.entries(feature.passThrough))
        {
            assert.ok(feature.scenes.includes(sceneId), feature.id);
            assert.ok(game.scenes[sceneId].transitions[name], feature.id);
        }
    }
});

test(WORDS.titles.registry6, () =>
{
    const folders = readdirSync(FileUrl(paths.modulesFolder), { withFileTypes: true })
        .filter((entry) =>
        {
            return entry.isDirectory();
        })
        .map((entry) =>
        {
            return entry.name;
        });
    for (const folder of folders)
    {
        assert.ok(claimed(keys.modules).includes(folder), folder);
    }
});

test(WORDS.titles.registry7, () =>
{
    for (const scene of Object.values(game.scenes))
    {
        for (const moduleId of scene.modules ?? [])
        {
            assert.ok(claimed(keys.modules).includes(moduleId), moduleId);
        }
    }
});

test(WORDS.titles.registry8, () =>
{
    const known = sectionIds();
    const owned = claimed(keys.sections);
    assert.ok(known.length > 0);
    for (const sectionId of owned)
    {
        assert.ok(known.includes(sectionId), sectionId);
    }
    assert.equal(new Set(owned).size, owned.length);
});

test(WORDS.titles.registry9, () =>
{
    for (const path of claimed(keys.files))
    {
        assert.ok(existsSync(FileUrl(paths.repoRoot + path)), path);
    }
});

test(WORDS.titles.registry10, () =>
{
    const flags = ReadJson(paths.flags);
    const settings = Object.values(flags.settings);
    const modules = Object.values(flags.modules);
    for (const flag of claimed(keys.flags))
    {
        assert.ok(modules.includes(flag.module), flag.module);
        assert.ok(settings.includes(flag.setting), flag.setting);
    }
});

test(WORDS.titles.registry11, () =>
{
    const doc = ReadText(paths.doc);
    for (const feature of features)
    {
        const bare = feature.name.replace(WORDS.namePrefix, WORDS.empty);
        assert.ok(doc.includes(feature.id) || doc.includes(bare), feature.id);
    }
});
