// Unit tests for Phase 2: combatBackdropOverrides runtime model (Unity viewport crop/zoom,
// Fixed vs. Parallax vs. Seamless Looping layers, Rear vs. Foreground stacks, deterministic
// Seat/Region/Node-Type/Node-Tag selection rules), layeredEnvironmentGeometry/Html, and Backdrop
// Studio catalog/simulation/serialization. Uses synthetic fixture ids only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    ApplySceneBackdropOverride,
    BackdropOverrideRevision,
    GetSceneBackdropOverride,
    MatchAllBackdropRules,
    MatchBackdropRule,
    NormalizeBackdropLayer,
    NormalizeBackdropViewport,
    ResetLiveBackdropOverrides,
    SetLiveBackdropOverrides,
    ValidateBackdropOverrides,
} from '../src/model/combatBackdropOverrides.js';
import {
    BuildBackdropDiff,
} from '../tools/score-studio/studio/workspace/backdrops/backdropStudioAnalysis.js';
import {
    layeredEnvironmentGeometry,
    layeredEnvironmentHtml,
} from '../src/ui/components/layeredEnvironment.js';
import {
    AllBackdropAssets,
    AllBackdropScenes,
    FilterBackdropAssets,
    HydrateBackdropScene,
    SerializeBackdropOverrides,
    SimulateMapNodeBackdrop,
} from '../tools/score-studio/studio/workspace/backdrops/backdropCatalogModel.js';

test('NormalizeBackdropViewport clamps crop bounds, floorPercent, and zoom cleanly', () =>
{
    const clamped = NormalizeBackdropViewport({
        x: 0.9,
        y: -0.5,
        width: 0.6,
        height: 0.1,
        floorPercent: 120,
        zoom: 9,
    });
    assert.equal(clamped.width, 0.6);
    assert.equal(clamped.height, 0.25);
    assert.ok(Math.abs(clamped.x - 0.4) < 1e-6, 'x should clamp to 1 - width');
    assert.equal(clamped.y, 0);
    assert.equal(clamped.floorPercent, 95);
    assert.equal(clamped.zoom, 2.5);
});

test('NormalizeBackdropLayer assigns stack bands, motion modes, and loop parameters', () =>
{
    const rearFixed = NormalizeBackdropLayer({
        id: 'fixtureSky',
        role: 'backdrop',
        asset: 'assets/fixture/sky.webp',
    });
    assert.equal(rearFixed.stack, 'rear');
    assert.equal(rearFixed.motionMode, 'fixed');
    assert.equal(rearFixed.visible, true);

    const fgLoop = NormalizeBackdropLayer({
        id: 'fixtureMist',
        role: 'prop',
        stack: 'foreground',
        motionMode: 'loop',
        asset: 'assets/fixture/mist.webp',
        loop: { speedX: 240, speedY: -40, durationMs: 18000, repeatX: true, repeatY: false },
    });
    assert.equal(fgLoop.stack, 'foreground');
    assert.equal(fgLoop.motionMode, 'loop');
    assert.equal(fgLoop.loop.speedX, 240);
    assert.equal(fgLoop.loop.speedY, -40);
    assert.equal(fgLoop.loop.durationMs, 18000);
});

test('SetLiveBackdropOverrides and ApplySceneBackdropOverride update viewport, hide invisible layers, and preserve stack order', () =>
{
    ResetLiveBackdropOverrides();
    const rev0 = BackdropOverrideRevision();
    assert.equal(GetSceneBackdropOverride('fixtureSceneA'), null);

    SetLiveBackdropOverrides({
        version: 1,
        scenes: {
            fixtureSceneA: {
                label: 'Fixture Vista',
                viewport: { x: 0.1, y: 0.05, width: 0.8, height: 0.9, floorPercent: 70, zoom: 1.25 },
                layers: [
                    {
                        id: 'fixtureLayer1',
                        role: 'backdrop',
                        stack: 'rear',
                        motionMode: 'loop',
                        asset: 'assets/fixture/clouds.webp',
                        visible: true,
                        loop: { speedX: 200, speedY: 0, durationMs: 20000 },
                    },
                    {
                        id: 'fixtureLayerHidden',
                        role: 'prop',
                        stack: 'rear',
                        motionMode: 'fixed',
                        asset: 'assets/fixture/hidden.webp',
                        visible: false,
                    },
                    {
                        id: 'fixtureLayerFg',
                        role: 'prop',
                        stack: 'foreground',
                        motionMode: 'parallax',
                        parallaxDepth: 0.4,
                        asset: 'assets/fixture/leaves.webp',
                        visible: true,
                    },
                ],
            },
        },
        rules: [],
    });

    assert.ok(BackdropOverrideRevision() > rev0);
    const applied = ApplySceneBackdropOverride({
        id: 'fixtureSceneA',
        label: 'Stock Vista',
        layers: [],
    });
    assert.equal(applied.label, 'Fixture Vista');
    assert.equal(applied.viewport.width, 0.8);
    assert.equal(applied.viewport.zoom, 1.25);
    assert.equal(applied.layers.length, 2, 'hidden layers should be filtered out at combat render time');

    const html = layeredEnvironmentHtml(applied);
    assert.ok(html.includes('layered-loop'), 'looping layer should carry layered-loop class');
    assert.ok(html.includes('layered-parallax'), 'parallax layer should carry layered-parallax class');
    const rearEnd = html.indexOf('</div><div class="layered-environment-effects"');
    const fgStart = html.indexOf('layered-parallax');
    assert.ok(rearEnd > 0 && fgStart > rearEnd, 'foreground stack layer must render inside .layered-environment-effects');

    const geom = layeredEnvironmentGeometry(applied, { width: 1280, height: 720 }, {});
    assert.equal(geom.length, 2);
    assert.equal(geom[0].width, 1280 + 200, 'loop layer width should expand by |speedX| for seamless travel');
    assert.equal(geom[0].x, -200, 'positive speedX loop layer should offset left by speedX');

    ResetLiveBackdropOverrides();
});

test('MatchBackdropRule deterministically resolves Seat/Region/NodeType/NodeTag rules without gameplay RNG', () =>
{
    const table = {
        version: 1,
        scenes: {},
        rules: [
            {
                id: 'fixtureRuleA',
                seatId: 'fixtureSeat',
                regionId: 'fixtureRegion',
                nodeType: 'fixtureNodeType',
                nodeTags: ['fixtureTagA', 'fixtureTagB'],
                sceneId: 'fixtureTargetScene',
                weight: 3,
                extraLayers: [{ id: 'extraMist', role: 'filter', asset: 'assets/fixture/mist.webp' }],
            },
        ],
    };

    const hitA = MatchBackdropRule(
        {
            seatId: 'fixtureSeat',
            regionId: 'fixtureRegion',
            nodeType: 'fixtureNodeType',
            nodeTags: ['fixtureTagA', 'fixtureTagB', 'fixtureTagExtra'],
            seedString: 'seed-1',
            nodeId: 'node-4',
        },
        table,
    );
    const hitB = MatchBackdropRule(
        {
            seatId: 'fixtureSeat',
            regionId: 'fixtureRegion',
            nodeType: 'fixtureNodeType',
            nodeTags: ['fixtureTagA', 'fixtureTagB'],
            seedString: 'seed-1',
            nodeId: 'node-4',
        },
        table,
    );
    assert.ok(hitA);
    assert.equal(hitA.sceneId, 'fixtureTargetScene');
    assert.equal(hitA.rule.id, 'fixtureRuleA');
    assert.equal(hitA.extraLayers.length, 1);
    assert.equal(hitA.sceneId, hitB.sceneId);

    const miss = MatchBackdropRule(
        {
            seatId: 'fixtureSeat',
            regionId: 'fixtureRegion',
            nodeType: 'fixtureNodeType',
            nodeTags: ['fixtureTagA'],
        },
        table,
    );
    assert.equal(miss, null, 'missing required nodeTag should not match');
});

test('Backdrop catalog, asset filter, simulator, and serialization produce valid override tables', () =>
{
    const scenes = AllBackdropScenes();
    assert.ok(scenes.length > 0, 'expected stock layered combat scenes');
    const assets = AllBackdropAssets();
    assert.ok(assets.length > 0, 'expected backdrop layer assets');

    const firstAsset = assets[0];
    const filtered = FilterBackdropAssets(assets, firstAsset.label.slice(0, 4));
    assert.ok(filtered.some((item) => item.asset === firstAsset.asset));

    const hydrated = HydrateBackdropScene(scenes[0].id, null);
    assert.equal(hydrated.id, scenes[0].id);
    assert.ok(hydrated.layers.length > 0);
    assert.equal(hydrated.viewport.width, 1);

    const simHit = SimulateMapNodeBackdrop(
        { seatId: 'fixtureSeat', regionId: '', nodeType: '', nodeTag: 'fixtureTag', timeId: '', weatherId: '' },
        {
            version: 1,
            scenes: {},
            rules: [
                {
                    id: 'fixtureSimRule',
                    seatId: 'fixtureSeat',
                    nodeTags: ['fixtureTag'],
                    sceneId: scenes[0].id,
                    weight: 2,
                },
            ],
        },
    );
    assert.equal(simHit.sceneId, scenes[0].id);
    assert.equal(simHit.matchedRule?.id, 'fixtureSimRule');

    const serialized = SerializeBackdropOverrides(
        { [scenes[0].id]: hydrated },
        [{ id: 'fixtureSimRule', seatId: 'fixtureSeat', nodeTags: ['fixtureTag', ''], sceneId: scenes[0].id, weight: 0 }],
    );
    assert.equal(serialized.version, 1);
    assert.equal(serialized.rules[0].weight, 1);
    assert.deepEqual(serialized.rules[0].nodeTags, ['fixtureTag']);
});

test('MatchAllBackdropRules computes weighted % odds, ValidateBackdropOverrides flags defects, and BuildBackdropDiff reports changes', () =>
{
    const table = {
        version: 1,
        scenes: {
            fixtureBadScene: {
                layers: [
                    { id: 'layerEmpty', asset: '', motionMode: 'fixed' },
                    { id: 'layerStillLoop', asset: 'assets/fixture/clouds.webp', motionMode: 'loop', loop: { speedX: 0, speedY: 0 } },
                ],
            },
        },
        rules: [
            { id: 'fixtureRuleA', seatId: 'fixtureSeat', sceneId: 'fixtureScene1', weight: 3 },
            { id: 'fixtureRuleB', seatId: 'fixtureSeat', sceneId: 'fixtureScene2', weight: 1 },
            { id: 'fixtureRuleBroken', seatId: 'fixtureSeat', sceneId: '', weight: 1 },
        ],
    };

    const matches = MatchAllBackdropRules({ seatId: 'fixtureSeat' }, table);
    assert.equal(matches.length, 2);
    assert.equal(matches[0].percent, 75);
    assert.equal(matches[1].percent, 25);

    const issues = ValidateBackdropOverrides(table);
    assert.ok(issues.some((item) => item.kind === 'emptyAsset'));
    assert.ok(issues.some((item) => item.kind === 'zeroSpeedLoop'));
    assert.ok(issues.some((item) => item.kind === 'missingScene'));

    const diff = BuildBackdropDiff(
        { version: 1, scenes: {}, rules: [] },
        table,
    );
    assert.equal(diff.length, 4);
    assert.ok(diff.every((row) => row.kind === 'added'));
});
