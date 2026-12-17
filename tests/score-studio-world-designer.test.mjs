import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import cases from './fixtures/world-designer.json' with { type: 'json' };
import settings from '../tools/score-studio/studio/workspace/worldStyles.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/authoring.json' with { type: 'json' };
import { createShotStates } from '../src/dev/shotStates.js';
import { ResolveWorld } from '../src/ui/worldView.js';
import {
    DuplicateWorld,
    EffectiveWorld,
    FillWorldScenes,
    OriginalWorld,
    ReadWorlds,
    RebaseWorld,
    SaveWorlds,
    SceneSource,
    WorldBases,
    WorldProblems,
} from '../tools/score-studio/studio/workspace/worldModel.js';

const base = readFileSync(settings.path, cases.encoding);
const original = OriginalWorld(base);
const { preset, previewScene, defaults, choices } = settings;

function fresh()
{
    return { active: preset, profiles: { [preset]: structuredClone(defaults) } };
}

test(cases.coverage, () =>
{
    const game = createShotStates({});
    const { assets } = JSON.parse(readFileSync(cases.manifest, cases.encoding));
    const css = readFileSync(cases.css, cases.encoding);
    for (const { value } of choices)
    {
        assert.equal(assets[value]?.common?.path, value);
    }
    assert.deepEqual(Object.keys(defaults.scenes), Object.keys(settings.sceneLabels));
    for (const key of Object.keys(settings.sceneLabels))
    {
        assert.ok(settings.screenChoices.some(item => item.value === key && item.scene === key));
        assert.ok(css.includes(key), key);
    }
    for (const { shot, scene } of settings.screenChoices)
    {
        assert.ok(game[shot] instanceof Function, shot);
        assert.ok(defaults.scenes[scene], scene);
    }
});

test(cases.inheritance, () =>
{
    const library = fresh();
    const parent = library.profiles[preset];
    const [kind] = Object.keys(parent.nodes);
    const [, missing] = Object.keys(defaults.scenes);
    delete parent.scenes[missing];
    parent.scenes[previewScene] = choices[1].value;
    const before = structuredClone(parent);
    DuplicateWorld(library, true);
    const child = library.profiles[library.active];
    child.nodes = { [kind]: { name: cases.actor } };
    FillWorldScenes(library);
    assert.deepEqual(child.scenes, { [missing]: defaults.scenes[missing] });
    assert.equal(SceneSource(library, previewScene), parent.name);
    assert.equal(SceneSource(library, missing), child.name);
    assert.deepEqual(parent, before);
    parent.nodes[kind].blurb = cases.blurb;
    assert.deepEqual(ResolveWorld(library).nodes[kind], { name: cases.actor, blurb: cases.blurb });
    DuplicateWorld(library);
    assert.equal(library.profiles[library.active].inherits, undefined);
    assert.deepEqual(WorldProblems(library), []);
});

test(cases.reset, () =>
{
    const library = fresh();
    library.active = settings.original;
    DuplicateWorld(library);
    library.profiles[library.active].subtitle = cases.actor;
    RebaseWorld(library, preset);
    assert.equal(EffectiveWorld(library, original).subtitle, cases.actor);
    assert.equal(EffectiveWorld(library, original).tagline, defaults.tagline);
    const key = library.active;
    library.active = preset;
    assert.ok(!WorldBases(library).some(entry => entry.value === key));
    assert.throws(() => RebaseWorld(library, key));
    library.active = key;
    RebaseWorld(library, settings.original);
    assert.deepEqual(EffectiveWorld(library, original).palette, original.palette);
    assert.equal(ResolveWorld(library).subtitle, cases.actor);
    assert.deepEqual(WorldProblems(library), []);
});

test(cases.roundTrip, async () =>
{
    let text = base;
    const api = {
        SaveFile(path, next, previous)
        {
            assert.equal(path, settings.path);
            assert.equal(previous, text);
            text = next;
            return {};
        },
        ReadFile(path)
        {
            assert.equal(path, settings.path);
            return text;
        },
    };
    const library = ReadWorlds(base);
    library.active = preset;
    DuplicateWorld(library, true);
    FillWorldScenes(library);
    const { saved } = await SaveWorlds(api, base, library);
    const reloaded = ReadWorlds(saved);
    assert.deepEqual(ResolveWorld(reloaded), ResolveWorld(library));
    reloaded.active = settings.original;
    await SaveWorlds(api, saved, reloaded);
    assert.equal(ResolveWorld(ReadWorlds(text)), undefined);
    assert.deepEqual(ReadWorlds(text).profiles, library.profiles);
    const before = JSON.parse(base);
    const after = JSON.parse(text);
    delete before.components.worldStyles;
    delete after.components.worldStyles;
    assert.deepEqual(after, before);
});

test(cases.invalid, async () =>
{
    const [[ink]] = settings.contrast;
    const [font] = Object.keys(settings.options);
    const patches = [
        { inherits: cases.unknown },
        { inherits: preset },
        { scenes: { [previewScene]: cases.absent } },
        { palette: { [ink]: cases.ink } },
        { [font]: cases.invalidOption },
        { name: settings.words.original },
    ];
    for (const patch of patches)
    {
        const library = fresh();
        Object.assign(library.profiles[preset], patch);
        const errors = WorldProblems(library);
        assert.ok(errors.length);
        await assert.rejects(SaveWorlds({}, base, library), { message: errors.join(config.line) });
        if (patch.inherits)
        {
            assert.equal(ResolveWorld(library), undefined);
        }
    }
});
