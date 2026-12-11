// What features do to the game file: scenes, modules, module settings, title entries, the single
// fight start mode, and the switch round trip. Cases are in tests/fixtures/game-features/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    EffectiveGame,
    HiddenMenuActions,
} from '../src/model/gameFeatures/featureGraph.js';
import {
    DependentsOf,
    IsFeatureOn,
    RequirementsOf,
    SwitchPlan,
    WithFeatureSwitched,
} from '../src/model/gameFeatures/featureState.js';
import { SingleFightPlan } from '../src/model/gameFeatures/singleFight.js';
import { FeatureProblems } from '../src/model/gameFeatures/featureProblems.js';
import { SceneGraphErrors } from '../engine/core/scenes/sceneGraph.js';
import { realGame } from './helpers/gameFeaturesFixture.mjs';

const CASES_URL = new URL('./fixtures/game-features/graph-cases.json', import.meta.url);
const TRANSITION_SEPARATOR = '.';
const START_MODE_KEY = 'startMode';
const { cases } = JSON.parse(readFileSync(CASES_URL, 'utf8'));
const stock = realGame();

function switchedOff(game, ids, startMode)
{
    const off = ids.reduce((current, id) =>
    {
        return WithFeatureSwitched(current, id, false);
    }, game);
    if (!startMode)
    {
        return off;
    }
    return {
        ...off,
        features: {
            ...off.features,
            [START_MODE_KEY]: startMode,
        },
    };
}

function transitionOf(effective, key)
{
    const [sceneId, name] = key.split(TRANSITION_SEPARATOR);

    return effective.scenes[sceneId]?.transitions?.[name];
}

function checkShape(effective, expected)
{
    for (const sceneId of expected.absentScenes ?? [])
    {
        assert.equal(effective.scenes[sceneId], undefined, `scene ${sceneId}`);
    }
    for (const [key, target] of Object.entries(expected.transitions ?? {}))
    {
        assert.equal(transitionOf(effective, key) ?? null, target, key);
    }
    for (const key of expected.absentTransitions ?? [])
    {
        assert.equal(transitionOf(effective, key), undefined, key);
    }
    if (expected.scenes)
    {
        assert.deepEqual(Object.keys(effective.scenes).sort(), [...expected.scenes].sort());
    }
}

function checkModules(effective, expected)
{
    for (const [sceneId, rule] of Object.entries(expected.modulesOf ?? {}))
    {
        if (rule === null)
        {
            assert.equal(effective.scenes[sceneId], undefined, sceneId);
            continue;
        }
        const listed = effective.scenes[sceneId].modules;
        rule.has.forEach((id) => assert.ok(listed.includes(id), `${sceneId} has ${id}`));
        rule.lacks.forEach((id) => assert.ok(!listed.includes(id), `${sceneId} lacks ${id}`));
    }
    for (const [moduleId, settings] of Object.entries(expected.moduleSettings ?? {}))
    {
        assert.deepEqual(effective.modules[moduleId], settings, moduleId);
    }
}

test('a game file with no switches is its own effective game', () =>
{
    assert.equal(EffectiveGame(stock), stock);
    assert.deepEqual(HiddenMenuActions(stock), []);
});

for (const scenario of cases)
{
    test(scenario.name, () =>
    {
        const game = switchedOff(stock, scenario.off, scenario.startMode);
        const effective = EffectiveGame(game);
        checkShape(effective, scenario);
        checkModules(effective, scenario);
        for (const action of scenario.hiddenActions ?? [])
        {
            assert.ok(HiddenMenuActions(game).includes(action), action);
        }
        assert.deepEqual(SceneGraphErrors(effective), []);
    });
}

test('switching a feature off and on again returns the game file unchanged', () =>
{
    for (const id of ['poise', 'shops', 'rewards', 'continueSave', 'quests'])
    {
        const off = WithFeatureSwitched(stock, id, false);
        assert.notDeepEqual(off, stock, id);
        assert.deepEqual(WithFeatureSwitched(off, id, true), stock, id);
    }
});

test('the features that need a feature follow it off, and what it needs follows it on', () =>
{
    assert.deepEqual(DependentsOf('map').sort(), ['events', 'quests']);
    assert.deepEqual(RequirementsOf('quests').sort(), ['events', 'map']);
    const plan = SwitchPlan(stock, 'map', false);
    assert.deepEqual(plan.follow.sort(), ['events', 'quests']);
    const off = WithFeatureSwitched(stock, 'map', false);
    assert.equal(IsFeatureOn(off, 'quests'), false);
    const back = WithFeatureSwitched(off, 'quests', true);
    assert.equal(IsFeatureOn(back, 'map'), true);
    assert.deepEqual(back, stock);
});

test('a locked feature cannot be switched off', () =>
{
    assert.deepEqual(WithFeatureSwitched(stock, 'combat', false), stock);
    assert.equal(IsFeatureOn(stock, 'combat'), true);
});

test('the single fight plan reads the configured fight, and a campaign has none', () =>
{
    assert.equal(SingleFightPlan(stock), null);
    const fight = { character: 'ashenKnight', enemy: 'mirrorKnight' };
    const game = {
        ...switchedOff(stock, [], 'singleFight'),
        features: { startMode: 'singleFight', singleFight: fight },
    };
    assert.deepEqual(SingleFightPlan(game), { scene: 'combat', settings: fight });
});

test('a single fight needs a character and an enemy that exist', () =>
{
    const content = {
        classes: [{ id: 'ashenKnight' }],
        enemies: [{ id: 'mirrorKnight' }],
    };
    const make = (fight) =>
    {
        return {
            ...stock,
            features: { startMode: 'singleFight', singleFight: fight },
        };
    };
    assert.deepEqual(FeatureProblems(make({ character: 'ashenKnight', enemy: 'mirrorKnight' }), content), []);
    const missing = FeatureProblems(make({ character: 'ashenKnight' }), content);
    assert.deepEqual(missing.map((entry) => entry.path), ['game.features.singleFight.enemy']);
    const unknown = FeatureProblems(make({ character: 'nobody', enemy: 'nobody' }), content);
    assert.equal(unknown.length, 2);
});
