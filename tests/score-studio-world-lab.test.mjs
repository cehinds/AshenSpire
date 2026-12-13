import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import cases from './fixtures/score-studio-world-lab.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { ActiveWorld, NODE_TYPES, ACT_NAMES, ResolveWorld, ActTitle } from '../src/ui/worldView.js';
import { RunRules, RuleProblems } from '../tools/score-studio/studio/workspace/ruleSimulation.js';
import config from '../tools/score-studio/studio/workspace/authoring.json' with { type: 'json' };
import settings from '../tools/score-studio/studio/workspace/worldStyles.json' with { type: 'json' };
import {
    DuplicateWorld,
    ReadWorlds,
    SaveWorlds,
    WorldProblems,
} from '../tools/score-studio/studio/workspace/worldModel.js';

const encode = value => JSON.stringify(value, null, config.indent) + config.line;
const base = encode(cases.seed);

test(cases.lab, async () =>
{
    await import('../tools/score-studio/studio/naming.js');
    await import('../tools/score-studio/studio/cardFaceBuild.js');
    const { TriggerPreviewSentence } = await import('../tools/score-studio/studio/effectText.js');
    const card = { ...cases.card, triggers: [structuredClone(cases.rule)] };
    const before = structuredClone(card);
    const result = RunRules(card, {
        hp: config.scenario.hero.hp,
        enemy: contentBundle.enemies[0].id,
        event: cases.rule.on,
        times: cases.times,
    });
    const gain = result.after.block - result.before.block;
    const [effect] = cases.rule.do;
    assert.equal(gain, effect.amount);
    assert.deepEqual(result.fires, [cases.one]);
    assert.ok(TriggerPreviewSentence(card, cases.rule).includes(String(gain)));
    assert.deepEqual(card, before);
});

test(cases.invalid, () =>
{
    assert.deepEqual(RuleProblems([cases.rule]), []);
    assert.ok(RuleProblems([cases.forbidden]).length);
    assert.ok(RuleProblems([cases.invalidTrigger]).includes(
        cases.one + config.space + config.words.noActions,
    ));
    assert.ok(RuleProblems(cases.invalidTrigger).length);
});

test(cases.profiles, async () =>
{
    let file = base;
    const api = {
        SaveFile(path, next, previous)
        {
            assert.equal(path, settings.path);
            assert.equal(previous, file);
            file = next;
            return {};
        },
        ReadFile(path)
        {
            assert.equal(path, settings.path);
            return file;
        },
    };
    const draft = ReadWorlds(base);
    assert.equal(draft.active, settings.original);
    draft.active = settings.preset;
    DuplicateWorld(draft);
    draft.profiles[draft.active].name = cases.rename;
    assert.deepEqual(draft.profiles[settings.preset], settings.defaults);
    const { saved } = await SaveWorlds(api, base, draft);
    assert.deepEqual(ReadWorlds(saved), draft);
    const original = ReadWorlds(saved);
    original.active = settings.original;
    await SaveWorlds(api, saved, original);
    assert.deepEqual(ReadWorlds(file), original);
    const source = JSON.parse(file);
    delete source.components.worldStyles;
    assert.equal(encode(source), base);
});

test(cases.contrast, async () =>
{
    const draft = ReadWorlds(base);
    const [[fg, bg]] = settings.contrast;
    const { palette } = draft.profiles[settings.preset];
    palette[fg] = palette[bg];
    assert.ok(WorldProblems(draft).length);
    await assert.rejects(SaveWorlds({}, base, draft), {
        message: WorldProblems(draft).join(config.line),
    });
});

test(cases.runtime, () =>
{
    const text = readFileSync(settings.path, cases.encoding);
    const { components } = JSON.parse(text);
    const { active, profiles } = ReadWorlds(text);
    const world = ResolveWorld({ profiles, active });
    assert.deepEqual(ActiveWorld, world);
    assert.deepEqual(ACT_NAMES, { ...components.actNames, ...world?.acts });
    for (const [number, title] of Object.entries(world?.acts ?? {}))
    {
        assert.equal(ActTitle(Number(number), cases.rename), title);
    }
    for (const [key, node] of Object.entries(components.nodeTypes))
    {
        assert.deepEqual(NODE_TYPES[key], { ...node, ...world?.nodes[key] });
    }
});
