// The features registry (games/ashenspire/content/gameFeatures.json): every entry names things that
// exist, every module and scene belongs to a feature, and the survey doc lists every feature.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    readFileSync,
    readdirSync,
} from 'node:fs';
import { AllFeatures } from '../src/model/gameFeatures/featureState.js';
import {
    SECTION_IDS_PATH,
    sectionIds,
} from './helpers/gameFeaturesFixture.mjs';

const GAME_PATH = new URL('../games/ashenspire/game.json', import.meta.url);
const MODULES_PATH = new URL('../games/ashenspire/modules/', import.meta.url);
const DOC_PATH = new URL('../docs/score-studio/FEATURES.md', import.meta.url);
const REPO_ROOT = new URL('../', import.meta.url);
const NOTE_KEY = Symbol.for('ashenspire.balance.note');
const game = JSON.parse(readFileSync(GAME_PATH, 'utf8'));
const features = AllFeatures();

function claimed(key)
{
    return features.flatMap((feature) =>
    {
        return feature[key];
    });
}

test('feature ids are unique and every requirement is a feature', () =>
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
            assert.ok(ids.includes(required), `${feature.id} requires ${required}`);
        }
    }
});

test('every feature has a name and a one line note', () =>
{
    for (const feature of features)
    {
        assert.ok(feature.name, `${feature.id} name`);
        assert.ok(feature[NOTE_KEY], `${feature.id} note`);
        assert.ok(!feature[NOTE_KEY].includes('\n'));
    }
});

test('every scene a feature names is a scene of game.json, and every scene has an owner', () =>
{
    const sceneIds = Object.keys(game.scenes);
    for (const sceneId of claimed('scenes'))
    {
        assert.ok(sceneIds.includes(sceneId), `scene ${sceneId}`);
    }
    for (const sceneId of sceneIds)
    {
        assert.ok(claimed('scenes').includes(sceneId), `${sceneId} has no feature`);
    }
});

test('every transition a feature names exists', () =>
{
    for (const key of claimed('transitions'))
    {
        const [sceneId, name] = key.split('.');
        assert.ok(game.scenes[sceneId]?.transitions?.[name], key);
    }
});

test('every pass-through names a transition of a scene its feature owns', () =>
{
    for (const feature of features)
    {
        for (const [sceneId, name] of Object.entries(feature.passThrough))
        {
            assert.ok(feature.scenes.includes(sceneId), `${feature.id} ${sceneId}`);
            assert.ok(game.scenes[sceneId].transitions[name], `${feature.id} ${name}`);
        }
    }
});

test('every module under games/ashenspire/modules belongs to a feature', () =>
{
    const folders = readdirSync(MODULES_PATH, { withFileTypes: true })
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
        assert.ok(claimed('modules').includes(folder), `${folder} has no feature`);
    }
});

test('every module a scene lists belongs to a feature', () =>
{
    for (const scene of Object.values(game.scenes))
    {
        for (const moduleId of scene.modules ?? [])
        {
            assert.ok(claimed('modules').includes(moduleId), moduleId);
        }
    }
});

test('every section exists in Score Studio and has one owner', () =>
{
    const known = sectionIds();
    const owned = claimed('sections');
    assert.ok(known.length > 0, SECTION_IDS_PATH);
    for (const sectionId of owned)
    {
        assert.ok(known.includes(sectionId), `section ${sectionId}`);
    }
    assert.equal(new Set(owned).size, owned.length);
});

test('every file exists', () =>
{
    for (const path of claimed('files'))
    {
        assert.ok(existsSync(new URL(path, REPO_ROOT)), path);
    }
});

test('every flag names a module and a setting the game reads', () =>
{
    const flagsPath = new URL('../games/ashenspire/content/simpleCombatFlags.json', import.meta.url);
    const flags = JSON.parse(readFileSync(flagsPath, 'utf8'));
    const settings = Object.values(flags.settings);
    const modules = Object.values(flags.modules);
    for (const flag of claimed('flags'))
    {
        assert.ok(modules.includes(flag.module), flag.module);
        assert.ok(settings.includes(flag.setting), flag.setting);
    }
});

test('the survey doc lists every feature by name', () =>
{
    const doc = readFileSync(DOC_PATH, 'utf8');
    for (const feature of features)
    {
        const bare = feature.name.replace(/^The /, '');
        assert.ok(doc.includes(feature.id) || doc.includes(bare), feature.id);
    }
});
