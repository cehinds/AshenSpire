// What features do to the game file: scenes, modules, module settings, title entries, the single
// fight start mode, and the switch round trip. Cases are in tests/fixtures/game-features/.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    EffectiveGame,
    HiddenHudParts,
    HiddenMenuActions,
} from '../engine/core/features/featureGraph.js';
import {
    DependentsOf,
    IsFeatureOn,
    RequirementsOf,
    SwitchPlan,
    WithFeatureSwitched,
} from '../engine/core/features/featureState.js';
import { SingleFightExit, SingleFightPlan } from '../engine/core/features/singleFight.js';
import { FeatureProblems } from '../engine/core/features/featureProblems.js';
import { SceneGraphErrors } from '../engine/core/scenes/sceneGraph.js';
import {
    ReadJson,
    REGISTRY,
    realGame,
    WORDS,
} from './helpers/gameFeaturesFixture.mjs';

const { ids, keys, expect } = WORDS;
const { cases } = ReadJson(WORDS.paths.graphCases);
const stock = realGame();
const FIGHT = {
    [keys.character]: ids.ashenKnight,
    [keys.enemy]: ids.mirrorKnight,
};

function withFeatures(game, features)
{
    return {
        ...game,
        [keys.features]: features,
    };
}

function switchedOff(game, offIds, startMode)
{
    const off = offIds.reduce((current, id) =>
    {
        return WithFeatureSwitched(REGISTRY, current, id, false);
    }, game);
    if (!startMode)
    {
        return off;
    }

    return withFeatures(off, {
        ...off[keys.features],
        [keys.startMode]: startMode,
    });
}

function transitionOf(effective, key)
{
    const [sceneId, name] = key.split(WORDS.dot);

    return effective[keys.scenes][sceneId]?.[keys.transitions]?.[name];
}

function checkShape(effective, expected)
{
    const scenes = effective[keys.scenes];
    for (const sceneId of expected.absentScenes ?? [])
    {
        assert.equal(scenes[sceneId], undefined, sceneId);
    }
    for (const [key, target] of Object.entries(expected[keys.transitions] ?? {}))
    {
        assert.equal(transitionOf(effective, key) ?? null, target, key);
    }
    for (const key of expected.absentTransitions ?? [])
    {
        assert.equal(transitionOf(effective, key), undefined, key);
    }
    if (expected[keys.scenes])
    {
        assert.deepEqual(Object.keys(scenes).sort(), [...expected[keys.scenes]].sort());
    }
}

function checkModules(effective, expected)
{
    for (const [sceneId, rule] of Object.entries(expected.modulesOf ?? {}))
    {
        if (rule === null)
        {
            assert.equal(effective[keys.scenes][sceneId], undefined, sceneId);
            continue;
        }
        const listed = effective[keys.scenes][sceneId][keys.modules];
        rule.has.forEach((id) => assert.ok(listed.includes(id), id));
        rule.lacks.forEach((id) => assert.ok(!listed.includes(id), id));
    }
    for (const [moduleId, settings] of Object.entries(expected.moduleSettings ?? {}))
    {
        assert.deepEqual(effective[keys.modules][moduleId], settings, moduleId);
    }
}

test(WORDS.titles.graph1, () =>
{
    assert.equal(EffectiveGame(REGISTRY, stock), stock);
    assert.deepEqual(HiddenMenuActions(REGISTRY, stock), []);
});

for (const scenario of cases)
{
    test(scenario.name, () =>
    {
        const game = switchedOff(stock, scenario.off, scenario.startMode);
        const effective = EffectiveGame(REGISTRY, game);
        checkShape(effective, scenario);
        checkModules(effective, scenario);
        for (const action of scenario.hiddenActions ?? [])
        {
            assert.ok(HiddenMenuActions(REGISTRY, game).includes(action), action);
        }
        const hudParts = HiddenHudParts(REGISTRY, game);
        for (const part of scenario.hiddenHudParts ?? [])
        {
            assert.ok(hudParts.includes(part), part);
        }
        for (const part of scenario.shownHudParts ?? [])
        {
            assert.ok(!hudParts.includes(part), part);
        }
        assert.deepEqual(SceneGraphErrors(effective), []);
    });
}

test(WORDS.titles.graph2, () =>
{
    for (const id of expect.roundTrip)
    {
        const off = WithFeatureSwitched(REGISTRY, stock, id, false);
        assert.notDeepEqual(off, stock, id);
        assert.deepEqual(WithFeatureSwitched(REGISTRY, off, id, true), stock, id);
    }
});

test(WORDS.titles.graph3, () =>
{
    assert.deepEqual(DependentsOf(REGISTRY, ids.map).sort(), expect.mapDependents);
    assert.deepEqual(RequirementsOf(REGISTRY, ids.quests).sort(), expect.questsRequirements);
    const plan = SwitchPlan(REGISTRY, stock, ids.map, false);
    assert.deepEqual(plan.follow.sort(), expect.mapDependents);
    const off = WithFeatureSwitched(REGISTRY, stock, ids.map, false);
    assert.equal(IsFeatureOn(REGISTRY, off, ids.quests), false);
    const back = WithFeatureSwitched(REGISTRY, off, ids.quests, true);
    assert.equal(IsFeatureOn(REGISTRY, back, ids.map), true);
    assert.deepEqual(back, stock);
});

test(WORDS.titles.graph4, () =>
{
    assert.deepEqual(WithFeatureSwitched(REGISTRY, stock, ids.combat, false), stock);
    assert.equal(IsFeatureOn(REGISTRY, stock, ids.combat), true);
});

test(WORDS.titles.graph5, () =>
{
    assert.equal(SingleFightPlan(REGISTRY, stock), null);
    const game = withFeatures(stock, {
        [keys.startMode]: keys.singleFight,
        [keys.singleFight]: FIGHT,
    });
    const plan = SingleFightPlan(REGISTRY, game);
    assert.deepEqual(plan.settings, FIGHT);
    assert.equal(plan.scene, ids.combat);
});

test(WORDS.titles.graph6, () =>
{
    const content = {
        [keys.classes]: [{ [keys.id]: ids.ashenKnight }],
        [keys.enemies]: [{ [keys.id]: ids.mirrorKnight }],
    };
    const make = (fight) =>
    {
        return withFeatures(stock, {
            [keys.startMode]: keys.singleFight,
            [keys.singleFight]: fight,
        });
    };
    assert.deepEqual(FeatureProblems(REGISTRY, make(FIGHT), content), []);
    const missing = FeatureProblems(
        REGISTRY,
        make({ [keys.character]: ids.ashenKnight }),
        content,
    );
    assert.deepEqual(missing.map((entry) => entry[keys.path]), [expect.missingEnemyPath]);
    const nobody = {
        [keys.character]: ids.nobody,
        [keys.enemy]: ids.nobody,
    };
    const unknown = FeatureProblems(REGISTRY, make(nobody), content);
    assert.equal(unknown.length, expect.unknownFightProblems);
});

test(WORDS.titles.graphExit, () =>
{
    const game = withFeatures(stock, {
        [keys.startMode]: keys.singleFight,
        [keys.singleFight]: FIGHT,
    });
    const plan = SingleFightPlan(REGISTRY, EffectiveGame(REGISTRY, game));
    assert.equal(plan.classId, ids.ashenKnight);
    assert.deepEqual(plan.encounter.enemies, [ids.mirrorKnight]);
    assert.equal(SingleFightExit(plan, expect.exitResults.win), ids.title);
    assert.equal(SingleFightExit(plan, expect.exitResults.loss), ids.title);
});
