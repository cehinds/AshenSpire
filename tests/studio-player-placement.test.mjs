import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-player-placement.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/sprites/spriteStudioConfig.json' with { type: 'json' };
import { rewardDom } from './helpers/dom.mjs';
import { PlaceSpriteStudioFrame } from '../src/ui/models/SpriteStudioPlacementModel.js';
import { RegisterGameContent } from '../tools/score-studio/studio/gameSource.js';
import { BuildSpriteLineupView, CreateSpriteStudioCanvas } from '../tools/score-studio/studio/workspace/sprites/spriteStudioStage.js';

function close(actual, expected)
{
    assert.ok(Math.abs(actual - expected) < fixture.epsilon);
}

test(fixture.title, async () =>
{
    const saved = fixture.globals.map(key => [key, globalThis[key]]);
    const dom = rewardDom();
    const draws = new Map();
    const create = dom.document.createElement;
    dom.document.createElement = tag =>
    {
        const node = create(tag);
        if (tag === fixture.canvasTag)
        {
            draws.set(node, []);
            const ctx = new Proxy({}, {
                get(_target, method)
                {
                    if (method === fixture.drawMethod)
                    {
                        return (...args) => draws.get(node).push(args);
                    }
                    return () => ({ addColorStop() {} });
                },
            });
            node.getContext = () => ctx;
            node.box = fixture.canvasBox;
        }
        return node;
    };
    class ImageFixture
    {
        listeners = new Map();
        addEventListener(type, callback) { this.listeners.set(type, callback); }
        set src(path)
        {
            this.path = path;
            [this.naturalWidth, this.naturalHeight] = path === fixture.lite
                ? fixture.mobileNative : path === fixture.unknownPath
                ? fixture.unknownNative : fixture.fullNative;
            queueMicrotask(() => this.listeners.get(fixture.loadEvent)?.());
        }
    }
    Object.assign(globalThis, dom, { Image: ImageFixture });
    RegisterGameContent(fixture.providerKind, PlaceSpriteStudioFrame);
    try
    {
        const base = {
            actorId: fixture.actorId,
            classId: fixture.classId,
            rigTable: fixture.rig,
            groupId: fixture.groupId,
            frameIndex: fixture.frameIndex,
            targetDurationMs: fixture.targetDurationMs,
        };
        const model = PlaceSpriteStudioFrame({ ...base, nativeSize: fixture.fullNative });
        fixture.rectKeys.forEach((key, index) => close(model[key], fixture.expectedDraw[index]));
        assert.equal(model.reference.height, fixture.referenceHeight);
        assert.deepEqual(model.durations, fixture.expectedDurations);
        const weightedTable = structuredClone(fixture.rig);
        const weightedFrames = weightedTable.classes[fixture.classId].groups[fixture.groupId].frames;
        weightedFrames.forEach(frame => { delete frame.durationMs; });
        const weighted = PlaceSpriteStudioFrame({ ...base, rigTable: weightedTable });
        assert.deepEqual(weighted.durations, fixture.weightedDurations);
        weightedFrames[fixture.secondIndex].weight = fixture.highWeight;
        assert.deepEqual(PlaceSpriteStudioFrame({ ...base, rigTable: weightedTable }).durations,
            fixture.weightedMixedDurations);
        const inferredTable = structuredClone(fixture.rig);
        inferredTable.actors[fixture.customActor] = { classId: fixture.classId };
        const inferred = PlaceSpriteStudioFrame({ ...base, classId: undefined,
            actorId: fixture.customActor, rigTable: inferredTable });
        assert.deepEqual(inferred.receipt.draw, model.receipt.draw);
        const lockedTable = structuredClone(fixture.rig);
        lockedTable.classes[fixture.classId].groups[fixture.groupId].lockIdlePixelScale = true;
        const locked = PlaceSpriteStudioFrame({ ...base, rigTable: lockedTable });
        assert.equal(locked.width, fixture.lockedWidth);
        assert.equal(locked.receipt.override.logicalPixelScale, fixture.lockScale);
        assert.equal(model.receipt.override.lockIdlePixelScale, false);
        const moved = PlaceSpriteStudioFrame({ ...base, movement: fixture.movement });
        close(moved.left - model.left, fixture.movement[fixture.zero]);
        close(moved.top - model.top, fixture.movement[fixture.one]);
        assert.equal(moved.width, model.width);
        const mobile = PlaceSpriteStudioFrame({ ...base, nativeSize: fixture.mobileNative,
            rasterTier: fixture.rasterTier });
        assert.equal(mobile.requestedPath, fixture.lite);
        assert.deepEqual(mobile.receipt.draw, model.receipt.draw);
        assert.deepEqual(mobile.head, model.head);

        let committed;
        let committedScale;
        const stage = CreateSpriteStudioCanvas({
            onAnchorDrag: (...point) => { committed = point; },
            onScaleDrag: scale => { committedScale = scale; },
        });
        const render = {
            ...base,
            rig: fixture.rig.classes[fixture.classId],
            group: fixture.rig.classes[fixture.classId].groups[fixture.groupId],
            frame: fixture.rig.classes[fixture.classId].groups[fixture.groupId].frames[fixture.frameIndex],
            idleFile: fixture.readyPath,
            layers: Object.fromEntries(config.layerKeys.map(key => [
                key,
                fixture.visibleLayers.includes(key),
            ])),
        };
        stage.render(render);
        const reference = PlaceSpriteStudioFrame({ ...render, reference: true });
        fixture.rectKeys.forEach((key, index) => close(reference[key], fixture.referenceDraw[index]));
        await Promise.resolve();
        const actual = draws.get(stage.node).at(-fixture.one);
        const density = config.stage.baseHeight / fixture.referenceHeight * model.outerScale;
        const expected = [
            config.stage.width / config.stage.half
                + (fixture.expectedDraw[fixture.zero] - fixture.floor[fixture.zero]) * density,
            config.stage.floorY
                + (fixture.expectedDraw[fixture.one] - fixture.floor[fixture.one]) * density,
            fixture.expectedDraw[fixture.one + fixture.one] * density,
            fixture.expectedDraw.at(-fixture.one) * density,
        ];
        actual.slice(fixture.one).forEach((value, index) => close(value, expected[index]));
        assert.deepEqual(stage.placement.model.receipt.draw, model.receipt.draw);
        const root = stage.placement.screen.root;
        stage.node.dispatchEvent(new dom.Event(fixture.pointerDown, {
            clientX: root[fixture.zero], clientY: root[fixture.one],
        }));
        dom.window.dispatchEvent(new dom.Event(fixture.pointerMove, {
            clientX: root[fixture.zero] + fixture.anchorDelta[fixture.zero] * density,
            clientY: root[fixture.one] + fixture.anchorDelta[fixture.one] * density,
        }));
        dom.window.dispatchEvent(new dom.Event(fixture.pointerUp));
        assert.deepEqual(committed, [
            render.rig.anchorX + fixture.anchorDelta[fixture.zero],
            render.rig.anchorY + fixture.anchorDelta[fixture.one],
        ]);
        const fullCamera = stage.placement.camera;
        stage.render({ ...render, rasterTier: fixture.rasterTier });
        await Promise.resolve();
        assert.equal(draws.get(stage.node).at(-fixture.one)[fixture.zero].path, fixture.lite);
        assert.deepEqual(stage.placement.camera, fullCamera);
        assert.deepEqual(stage.placement.model.receipt.native, fixture.mobileNative);
        stage.render(render);
        const scaleRoot = stage.placement.screen.root;
        const envelope = stage.placement.screen.envelope;
        const handle = [
            Math.max(config.stage.padding, Math.min(config.stage.width - config.stage.padding,
                envelope.x + envelope.w)),
            Math.max(config.stage.padding, Math.min(config.stage.floorY - config.stage.padding,
                envelope.y)),
        ];
        stage.node.dispatchEvent(new dom.Event(fixture.pointerDown, {
            clientX: handle[fixture.zero], clientY: handle[fixture.one],
        }));
        dom.window.dispatchEvent(new dom.Event(fixture.pointerMove, {
            clientX: scaleRoot[fixture.zero]
                + (handle[fixture.zero] - scaleRoot[fixture.zero]) * fixture.scalePointerFactor,
            clientY: scaleRoot[fixture.one]
                + (handle[fixture.one] - scaleRoot[fixture.one]) * fixture.scalePointerFactor,
        }));
        dom.window.dispatchEvent(new dom.Event(fixture.pointerUp));
        close(committedScale, fixture.scaleDragExpected);
        stage.render({ ...render, frameIndex: fixture.secondIndex,
            frame: render.group.frames[fixture.secondIndex] });
        assert.equal(stage.placement.model.frameIndex, fixture.secondIndex);
        assert.equal(stage.placement.model.receipt.override.frameOffset[fixture.zero],
            render.group.frames[fixture.secondIndex].offsetX);
        assert.notDeepEqual(stage.placement.model.receipt.draw, model.receipt.draw);
        assert.deepEqual(stage.placement.camera, fullCamera);
        stage.render({ ...render, rigTable: fixture.emptyRig, groupId: undefined,
            frame: { file: fixture.unknownPath } });
        await Promise.resolve();
        assert.equal(stage.placement.model.receipt.status, fixture.uncalibrated);
        assert.deepEqual(stage.placement.model.frame.size, fixture.unknownExpectedSize);
        assert.deepEqual(stage.placement.model.frame.drawOffset, fixture.unknownExpectedOffset);
        fixture.rectKeys.forEach((key, index) => close(stage.placement.model[key],
            fixture.unknownExpectedDraw[index]));
        stage.render({ ...render, rigTable: fixture.emptyRig, groupId: undefined,
            frame: { file: fixture.readyPath } });
        await Promise.resolve();
        fixture.rectKeys.forEach((key, index) => close(stage.placement.model[key],
            fixture.expectedReady[index]));
        assert.equal(stage.placement.model.receipt.status, fixture.readyStatus);

        const crop = PlaceSpriteStudioFrame({ actorId: fixture.cropClass,
            file: fixture.cropPath, nativeSize: fixture.cropNative, rigTable: fixture.emptyRig });
        assert.deepEqual(crop.frame.size, fixture.cropSize);
        assert.deepEqual(crop.frame.drawOffset, fixture.cropOffset);
        const cropMobile = PlaceSpriteStudioFrame({ actorId: fixture.cropClass,
            file: fixture.cropPath, nativeSize: fixture.cropMobileNative, rigTable: fixture.emptyRig });
        assert.deepEqual(cropMobile.receipt.draw, crop.receipt.draw);
        const otherClass = PlaceSpriteStudioFrame({ actorId: fixture.actorId,
            file: fixture.cropPath, nativeSize: fixture.cropNative, rigTable: fixture.emptyRig });
        assert.deepEqual(otherClass.receipt.draw, crop.receipt.draw);
        assert.deepEqual(otherClass.frame.size, fixture.cropSize);
        stage.render({ ...render, rigTable: fixture.emptyRig, groupId: undefined,
            frame: { file: fixture.cropPath } });
        await Promise.resolve();
        assert.deepEqual(stage.placement.model.receipt.draw, crop.receipt.draw);
        assert.deepEqual(stage.placement.model.frame.size, fixture.cropSize);
        const virtualOptions = { ...render, rig: fixture.virtualRig,
            rigTable: fixture.emptyRig, file: undefined };
        const virtual = PlaceSpriteStudioFrame(virtualOptions);
        assert.equal(virtual.receipt.path, fixture.path);
        assert.equal(virtual.rig, null);
        assert.equal(virtual.hostGroup, true);
        assert.deepEqual(virtual.durations, fixture.expectedDurations);
        fixture.rectKeys.forEach((key, index) => close(virtual[key], fixture.virtualDraw[index]));
        stage.render(virtualOptions);
        assert.deepEqual(stage.placement.model.receipt.draw, virtual.receipt.draw);
        stage.render({ ...virtualOptions, compareStock: true });
        assert.deepEqual(stage.placement.model.receipt.draw, virtual.receipt.draw);
        const lineup = BuildSpriteLineupView({ ...virtualOptions,
            activeGroupId: fixture.groupId, onSelectGroup() {}, onApplyPreset() {} });
        const lineupCanvas = lineup.querySelector(fixture.canvasTag);
        const lineupDraw = draws.get(lineupCanvas).at(-fixture.one);
        const virtualDensity = config.stage.baseHeight / fixture.referenceHeight;
        close(lineupDraw[fixture.one], config.stage.width / config.stage.half
            + (fixture.virtualDraw[fixture.zero] - fixture.floor[fixture.zero]) * virtualDensity);
        close(lineupDraw[fixture.one + fixture.one], config.stage.floorY
            + (fixture.virtualDraw[fixture.one] - fixture.floor[fixture.one]) * virtualDensity);
        const defaultOptions = { ...virtualOptions, groupId: fixture.defaultGroupId,
            group: fixture.defaultGroup, frameIndex: fixture.secondIndex,
            frame: fixture.defaultGroup.frames[fixture.secondIndex] };
        const defaultContact = PlaceSpriteStudioFrame(defaultOptions);
        assert.equal(defaultContact.receipt.path, fixture.defaultContactFile);
        assert.deepEqual(defaultContact.durations, fixture.defaultDurations);
        assert.equal(defaultContact.group.frames[fixture.secondIndex].isContact, true);
        stage.render(defaultOptions);
        await Promise.resolve();
        assert.equal(stage.placement.model.receipt.path, fixture.defaultContactFile);
        stage.render({ ...defaultOptions, compareStock: true });
        assert.deepEqual(stage.placement.model.receipt.draw, defaultContact.receipt.draw);
        assert.equal(PlaceSpriteStudioFrame({ actorId: fixture.unsupported }), null);
    }
    finally
    {
        for (const [key, value] of saved)
        {
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
        }
    }
});
