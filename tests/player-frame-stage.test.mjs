import fixture from './fixtures/player-frame-stage.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import { rewardDom } from './helpers/dom.mjs';
import { ART_SOURCE_EVENT } from '../src/ui/highResArt.js';
import { resetArtTier } from '../src/ui/artTier.js';
import { createAlternativeCardStage } from '../src/ui/alternativeCardStage.js';
import {
    SetLiveSpriteRigOverrides,
    ResetLiveSpriteRigOverrides,
} from '../src/model/spriteRigOverrides.js';

test(fixture.strings.title, async () =>
{
    const dom = rewardDom();
    let failFirstPaint = false;
    const create = dom.document.createElement.bind(dom.document);
    dom.document.createElement = tag =>
    {
        const node = create(tag);
        if (tag === fixture.strings.canvas)
        {
            node.getContext = () => ({
                clearRect()
                {
                    node.clearCount = (node.clearCount ?? fixture.signature.initialPaints)
                        + fixture.signature.paintIncrement;
                },
                save()
                {},
                restore()
                {},
                drawImage()
                {
                    if (failFirstPaint)
                    {
                        failFirstPaint = false;
                        throw new Error(fixture.strings.firstPaintFailure);
                    }
                },
                fillRect()
                {},
                getImageData: () => ({ data: new Uint8ClampedArray(fixture.numbers.rgbaChannels) }),
            });
        }
        return node;
    };
    const callbacks = new Map();
    let time = fixture.numbers.initialTimeMs;
    let serial = 0;
    const deferredImages = [];
    const deferredRasters = [];
    let deferRaster = false;
    const globals = {
        ...dom,
        performance: { now: () => time },
        Image: class
        {
            naturalWidth = fixture.numbers.nativeRasterSide;
            naturalHeight = fixture.numbers.nativeRasterSide;
            get src() { return this.url; }
            set src(value)
            {
                this.url = value;
                if (fixture.raster.fullFiles.some(path => value.includes(path)))
                {
                    this.naturalWidth = this.naturalHeight = fixture.raster.fullNativeSide;
                }
                if (value.includes(fixture.crossProfile.file))
                {
                    [this.naturalWidth, this.naturalHeight] = fixture.crossProfile.nativeSize;
                }
                const finish = () =>
                    value.includes(fixture.strings.missing) || value.includes(fixture.raster.missingLiteFile)
                        ? this.onerror?.() : this.onload?.();
                if (deferRaster && value.includes(fixture.raster.liteFile))
                {
                    deferredRasters.push(finish);
                }
                else if (value.includes(fixture.strings.deferred))
                {
                    deferredImages.push(finish);
                }
                else
                {
                    queueMicrotask(finish);
                }
            }
        },
        matchMedia: () => ({ matches: false }),
        requestAnimationFrame: callback =>
        {
            callbacks.set(++serial, callback);
            return serial;
        },
        cancelAnimationFrame: id => callbacks.delete(id),
    };
    const saved = Object.fromEntries(Object.keys(globals).map(key => [key, globalThis[key]]));
    Object.assign(globalThis, globals);
    const tick = milliseconds =>
    {
        time += milliseconds;
        const pending = [...callbacks.values()];
        callbacks.clear();
        pending.forEach(callback => callback(time));
    };
    let stage;
    try
    {
        SetLiveSpriteRigOverrides({
            classes: {
                reaver: {
                    anchorX: fixture.numbers.rigAnchorX,
                    anchorY: fixture.numbers.rigAnchorY,
                    groups: {
                        attackClip: {
                            triggers: [fixture.strings.attack],
                            poseScale: fixture.numbers.groupPoseScale,
                            lockIdlePixelScale: true,
                            frames: [
                                {
                                    file: fixture.strings.firstFile,
                                    durationMs: fixture.numbers.windupMs,
                                    offsetX: fixture.numbers.frameOffsetX,
                                    offsetY: fixture.numbers.frameOffsetY,
                                },
                                {
                                    file: fixture.strings.contactFile,
                                    durationMs: fixture.numbers.contactMs,
                                    isContact: true,
                                    scale: fixture.numbers.contactScale,
                                },
                            ],
                        },
                    },
                },
            },
            actors: {},
        });
        stage = createAlternativeCardStage(fixture.strings.reaver);
        await stage.ready;
        const neutral = stage.restArt;
        assert.equal(neutral.receipt.override.offset[0], fixture.numbers.rigAnchorX);
        assert.equal(neutral.receipt.override.offset[1], fixture.numbers.rigAnchorY);
        assert.deepEqual(stage.actionTiming(fixture.strings.attack), {
            totalMs: fixture.numbers.clipDurationMs,
            impactMs: fixture.numbers.windupMs,
        });
        assert.equal(stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs), true);
        assert.equal(stage.currentArt.receipt.path, fixture.strings.firstFile);
        assert.equal(stage.currentArt.receipt.override.groupId, fixture.strings.attackClip);
        assert.equal(stage.currentArt.receipt.override.poseScale, fixture.numbers.groupPoseScale);
        assert.deepEqual(stage.currentArt.receipt.override.offset, [
            fixture.numbers.expectedOffsetX,
            fixture.numbers.expectedOffsetY,
        ]);
        tick(fixture.numbers.contactSampleMs);
        assert.equal(stage.currentArt.receipt.path, fixture.strings.contactFile);
        assert.ok(
            Math.abs(
                stage.currentArt.receipt.override.poseScale - fixture.numbers.expectedContactScale,
            )
                < fixture.numbers.numericTolerance,
        );
        tick(fixture.numbers.recoverySampleMs);
        assert.equal(stage.currentArt.receipt.path, neutral.receipt.path);
        assert.deepEqual(stage.currentArt.receipt.draw, neutral.receipt.draw);
        ResetLiveSpriteRigOverrides();
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.equal(stage.currentArt.receipt.override.selection, fixture.strings.stock);
        assert.equal(stage.currentArt.receipt.override.requestedGroup, null);
        stage.settle();
        const fallbackReach = stage.el.dataset.maximumWidthRatio;
        SetLiveSpriteRigOverrides({
            classes: {
                reaver: {
                    groups: {
                        unavailable: {
                            triggers: [fixture.strings.attack],
                            frames: [{
                                file: fixture.strings.missingFile,
                                durationMs: fixture.numbers.unavailableDurationMs,
                            }],
                        },
                    },
                },
            },
            actors: {},
        });
        await new Promise(resolve => setTimeout(resolve, 0));
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.equal(stage.el.dataset.maximumWidthRatio, fallbackReach);
        assert.equal(stage.currentArt.receipt.override.selection, fixture.strings.stock);
        assert.equal(stage.currentArt.receipt.override.requestedGroup, fixture.strings.unavailable);
        stage.settle();
        SetLiveSpriteRigOverrides({
            classes: {
                reaver: {
                    groups: {
                        held: {
                            triggers: [fixture.strings.offensive],
                            poseScale: fixture.numbers.heldScale,
                            frames: [{
                                file: fixture.strings.firstFile,
                                offsetX: fixture.numbers.heldOffsetX,
                                offsetY: fixture.numbers.heldOffsetY,
                            }],
                        },
                    },
                },
            },
            actors: {},
        });
        await new Promise(resolve => setTimeout(resolve, 0));
        stage.setStance(fixture.strings.offensive);
        const held = stage.currentArt;
        assert.equal(held.receipt.path, fixture.strings.firstFile);
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.deepEqual(stage.currentArt.receipt.draw, held.receipt.draw);
        tick(fixture.numbers.returnSampleMs);
        assert.deepEqual(stage.currentArt.receipt.draw, held.receipt.draw);
        stage.setStance(null);
        SetLiveSpriteRigOverrides({
            classes: {
                reaver: {
                    groups: {
                        delayed: {
                            triggers: [fixture.strings.attack],
                            frames: [{
                                file: fixture.strings.deferredFile,
                                durationMs: fixture.numbers.recoverySampleMs,
                            }],
                        },
                    },
                },
            },
            actors: {},
        });
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        tick(fixture.numbers.deferredSampleMs);
        const elapsed = stage.presentation.elapsed;
        assert.equal(stage.currentArt.receipt.override.selection, fixture.strings.stock);
        deferredImages.splice(0).forEach(finish => finish());
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(
            stage.presentation.elapsed,
            elapsed,
            fixture.strings.clockUnchanged,
        );
        assert.equal(
            stage.currentArt.receipt.override.selection,
            fixture.strings.stock,
            fixture.strings.sourceSnapshotUnchanged,
        );
        stage.settle();
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.equal(stage.currentArt.receipt.path, fixture.strings.deferredFile);
        stage.settle();
        SetLiveSpriteRigOverrides({
            classes: {
                reaver: {
                    groups: {
                        reservation: {
                            triggers: [fixture.strings.attack],
                            frames: [{
                                file: fixture.strings.reservationFile,
                                durationMs: fixture.numbers.recoverySampleMs,
                            }],
                        },
                    },
                },
            },
            actors: {},
        });
        const reservedTiming = stage.actionTiming(fixture.strings.attack);
        deferredImages.splice(0).forEach(finish => finish());
        await new Promise(resolve => setTimeout(resolve, 0));
        stage.play(fixture.strings.attack, reservedTiming.totalMs);
        assert.equal(stage.currentArt.receipt.override.selection, fixture.strings.stock);
        stage.settle();
        stage.actionTiming(fixture.strings.attack);
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.equal(stage.currentArt.receipt.path, fixture.strings.reservationFile);
        stage.settle();
        const reservation = stage.reserveAction(fixture.strings.attack);
        assert.ok(reservation);
        ResetLiveSpriteRigOverrides();
        stage.actionTiming(fixture.strings.attack);
        assert.equal(reservation.play(fixture.numbers.clipDurationMs), true);
        assert.equal(reservation.play(fixture.numbers.clipDurationMs), false);
        assert.equal(stage.currentArt.receipt.path, fixture.strings.reservationFile);
        const reservedReceipt = stage.currentArt.receipt;
        const reservedClock = stage.presentation;
        await stage.sourceReady;
        assert.equal(stage.currentArt.receipt.path, fixture.strings.reservationFile);
        assert.deepEqual(stage.currentArt.receipt.draw, reservedReceipt.draw);
        assert.equal(stage.presentation.elapsed, reservedClock.elapsed);
        tick(reservation.timing.totalMs);
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.equal(stage.currentArt.receipt.override.selection, fixture.strings.stock);
        stage.settle();
        const cancelled = stage.reserveAction(fixture.strings.attack);
        assert.ok(cancelled);
        cancelled.cancel();
        assert.equal(cancelled.play(fixture.numbers.clipDurationMs), false);
        const rejectedRevision = stage.currentArt.receipt.sourceContext.revision;
        const rejected = stage.reserveAction(fixture.strings.attack);
        ResetLiveSpriteRigOverrides();
        failFirstPaint = true;
        assert.throws(() => rejected.play(), { message: fixture.strings.firstPaintFailure });
        assert.equal(stage.busy, false);
        assert.equal(rejected.play(), false);
        await stage.sourceReady;
        stage.settle();
        assert.notDeepEqual(stage.currentArt.receipt.sourceContext.revision, rejectedRevision);
        assert.equal(stage.busy, false);
        assert.equal(stage.currentArt.receipt.override.selection, fixture.strings.stock);
        for (const throughPlay of [true, false])
        {
            const beforeDefeat = stage.currentArt.receipt.sourceContext.revision;
            const terminalReservation = stage.reserveAction(fixture.strings.attack);
            assert.ok(terminalReservation);
            ResetLiveSpriteRigOverrides();
            if (throughPlay)
            {
                stage.play(fixture.strings.defeated);
            }
            else
            {
                stage.setRestPose(fixture.strings.defeated);
            }
            await stage.sourceReady;
            stage.settle();
            assert.equal(terminalReservation.play(), false);
            terminalReservation.cancel();
            assert.notDeepEqual(stage.currentArt.receipt.sourceContext.revision, beforeDefeat);
            assert.equal(stage.busy, false);
            stage.setRestPose(fixture.strings.idle);
        }
        stage.dispose();
        ResetLiveSpriteRigOverrides();
        for (const classId of fixture.classes)
        {
            stage = createAlternativeCardStage(classId);
            await stage.ready;
            stage.setStance(fixture.strings.offensive);
            const before = stage.currentArt;
            stage.play(fixture.strings.hit, fixture.numbers.clipDurationMs);
            tick(fixture.numbers.deferredSampleMs);
            assert.equal(stage.currentArt.image, before.image);
            assert.equal(stage.currentArt.receipt.draw.width, before.receipt.draw.width);
            assert.equal(stage.currentArt.receipt.draw.height, before.receipt.draw.height);
            assert.ok(stage.currentArt.left < before.left);
            stage.settle({ reaction: true });
            assert.deepEqual(stage.currentArt.receipt.draw, before.receipt.draw);
            stage.dispose();
        }
        stage = createAlternativeCardStage(fixture.strings.reaver, {
            weaponProfile: fixture.strings.pilotProfile,
        });
        await stage.ready;
        stage.setStance(fixture.strings.smash);
        const stockHeld = stage.currentArt;
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.deepEqual(stage.currentArt.receipt.draw, stockHeld.receipt.draw);
        stage.settle();
        SetLiveSpriteRigOverrides(fixture.heldSmashRig);
        await new Promise(resolve => setTimeout(resolve, 0));
        const customHeld = stage.currentArt;
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        assert.equal(stage.currentArt.receipt.path, customHeld.receipt.path);
        assert.deepEqual(stage.currentArt.receipt.draw, customHeld.receipt.draw);
        stage.dispose();
        ResetLiveSpriteRigOverrides();
        SetLiveSpriteRigOverrides(fixture.counterPrepare.rig);
        stage = createAlternativeCardStage(fixture.strings.reaver, {
            weaponProfile: fixture.strings.pilotProfile,
        });
        await stage.ready;
        stage.setStance(fixture.counterPrepare.stance);
        assert.deepEqual(
            stage.actionTiming(fixture.counterPrepare.action),
            fixture.counterPrepare.timing,
        );
        stage.play(fixture.counterPrepare.action, fixture.counterPrepare.timing.totalMs);
        for (const sample of fixture.counterPrepare.samples)
        {
            tick(sample.advanceMs);
            assert.equal(stage.currentArt.receipt.path, sample.path);
            assert.equal(stage.currentArt.receipt.override.frameIndex, sample.frameIndex);
            assert.equal(
                stage.currentArt.receipt.override.effectiveFrameDurationMs,
                sample.durationMs,
            );
        }
        stage.dispose();
        ResetLiveSpriteRigOverrides();
        SetLiveSpriteRigOverrides(fixture.signature.rig);
        stage = createAlternativeCardStage(fixture.strings.reaver, {
            weaponProfile: fixture.strings.pilotProfile,
        });
        await stage.ready;
        stage.setStance(fixture.counterPrepare.stance);
        stage.play(fixture.counterPrepare.action, fixture.signature.durationMs);
        assert.deepEqual(stage.currentArt.receipt.draw, fixture.signature.firstDraw);
        tick(fixture.signature.changedFrameSampleMs);
        assert.deepEqual(stage.currentArt.receipt.draw, fixture.signature.changedDraw);
        const paintedCanvas = stage.currentArt.canvas;
        const changedPaintCount = paintedCanvas.clearCount;
        tick(fixture.signature.identicalFrameSampleMs);
        assert.deepEqual(stage.currentArt.receipt.draw, fixture.signature.changedDraw);
        assert.equal(paintedCanvas.clearCount, changedPaintCount);
        stage.dispose();
        ResetLiveSpriteRigOverrides();
        for (const row of fixture.deadCases)
        {
            const offGroup = { triggers: [fixture.strings.offensive],
                frames: [{ file: fixture.strings.firstFile }] };
            SetLiveSpriteRigOverrides({ classes: { reaver: { groups: { off: offGroup } } }, actors: {} });
            stage = createAlternativeCardStage(fixture.strings.reaver);
            await stage.ready;
            stage.setStance(fixture.strings.offensive);
            assert.equal(stage.currentArt.receipt.path, fixture.strings.firstFile);
            SetLiveSpriteRigOverrides({ classes: { reaver: { groups: {
                off: offGroup,
                dead: { triggers: [fixture.strings.defeated], frames: [{ file: row.file }] },
            } } }, actors: {} });
            await new Promise(resolve => setTimeout(resolve, 0));
            stage.play(fixture.strings.defeated);
            assert.equal(stage.stance, fixture.strings.offensive);
            assert.equal(stage.pose, fixture.strings.defeated);
            assert.equal(stage.currentArt.receipt.path,
                row.deferred || row.missing ? fixture.strings.stockDefeatedFile : row.file);
            if (row.deferred)
            {
                deferredImages.splice(0).forEach(finish => finish());
                await new Promise(resolve => setTimeout(resolve, 0));
                assert.equal(stage.currentArt.receipt.path, row.file);
                assert.equal(stage.pose, fixture.strings.defeated);
            }
            assert.equal(stage.busy, false);
            stage.dispose();
            ResetLiveSpriteRigOverrides();
        }

        const events = dom.document.createElement(fixture.raster.eventHostTag);
        for (const name of [fixture.raster.addEventListener, fixture.raster.removeEventListener,
            fixture.raster.dispatchEvent]) dom.document[name] = events[name].bind(events);
        dom.document.documentElement = dom.document.createElement(fixture.raster.eventHostTag);
        const tier = async layout =>
        {
            dom.document.documentElement.setAttribute(fixture.raster.layoutAttribute, layout);
            dom.document.dispatchEvent(new dom.CustomEvent(ART_SOURCE_EVENT));
            await new Promise(resolve => setTimeout(resolve, 0));
        };
        resetArtTier();
        dom.document.documentElement.setAttribute(fixture.raster.layoutAttribute, fixture.raster.wide);
        SetLiveSpriteRigOverrides(fixture.raster.rig);
        stage = createAlternativeCardStage(fixture.strings.reaver);
        await stage.ready;
        stage.setStance(fixture.strings.offensive);
        assert.equal(stage.currentArt.image.naturalWidth, fixture.raster.fullNativeSide);
        assert.equal(stage.currentArt.receipt.raster.sha256, fixture.raster.fullSha256);
        stage.actionTiming(fixture.strings.attack);
        stage.play(fixture.strings.attack, fixture.numbers.clipDurationMs);
        tick(fixture.numbers.deferredSampleMs);
        const beforeRaster = stage.currentArt.receipt;
        const timing = stage.presentation;
        deferRaster = true;
        await tier(fixture.raster.narrow);
        assert.equal(stage.currentArt.image.naturalWidth, fixture.raster.fullNativeSide);
        await tier(fixture.raster.wide);
        deferredRasters.splice(0).forEach(finish => finish());
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(stage.currentArt.image.naturalWidth, fixture.raster.fullNativeSide);
        assert.equal(stage.currentArt.receipt.raster.path, fixture.raster.fullFile);
        deferRaster = false;
        await tier(fixture.raster.narrow);
        await stage.sourceReady;
        assert.equal(stage.currentArt.image.naturalWidth, fixture.raster.fullNativeSide);
        assert.equal(stage.currentArt.receipt.raster.path, fixture.raster.fullFile);
        assert.deepEqual(stage.currentArt.receipt.draw, beforeRaster.draw);
        assert.deepEqual(stage.currentArt.receipt.head, beforeRaster.head);
        assert.equal(stage.presentation.elapsed, timing.elapsed);
        assert.equal(stage.presentation.duration, timing.duration);
        stage.settle();
        assert.equal(stage.currentArt.image.naturalWidth, fixture.raster.liteNativeSide);
        assert.equal(stage.currentArt.receipt.path, fixture.raster.fullFile);
        assert.equal(stage.currentArt.receipt.raster.path, fixture.raster.liteFile);
        assert.equal(stage.currentArt.receipt.raster.sha256, fixture.raster.liteSha256);
        assert.equal(stage.currentArt.receipt.raster.url, fixture.raster.liteFile);
        assert.equal(stage.currentArt.receipt.raster.fallback, false);
        assert.deepEqual(stage.currentArt.receipt.draw, beforeRaster.draw);
        assert.deepEqual(stage.currentArt.receipt.head, beforeRaster.head);
        stage.dispose();
        assert.equal(events.listeners.get(ART_SOURCE_EVENT).length, 0);
        ResetLiveSpriteRigOverrides();
        SetLiveSpriteRigOverrides(fixture.raster.fallbackRig);
        stage = createAlternativeCardStage(fixture.strings.reaver);
        await stage.ready;
        stage.setStance(fixture.strings.offensive);
        assert.equal(stage.currentArt.image.naturalWidth, fixture.raster.fullNativeSide);
        assert.equal(stage.currentArt.receipt.path, fixture.raster.otherFullFile);
        assert.equal(stage.currentArt.receipt.raster.path, fixture.raster.otherFullFile);
        assert.equal(stage.currentArt.receipt.raster.requestedPath, fixture.raster.missingLiteFile);
        assert.equal(stage.currentArt.receipt.raster.sha256, fixture.raster.otherFullSha256);
        assert.equal(stage.currentArt.receipt.raster.fallback, true);

        stage.dispose();
        ResetLiveSpriteRigOverrides();
        SetLiveSpriteRigOverrides(fixture.crossProfile.rig);
        stage = createAlternativeCardStage(fixture.crossProfile.classId);
        await stage.ready;
        stage.setStance(fixture.strings.offensive);
        const cropped = stage.currentArt.receipt;
        assert.equal(cropped.path, fixture.crossProfile.file);
        assert.deepEqual(cropped.logical, fixture.crossProfile.logicalSize);
        assert.deepEqual(cropped.authored.drawOffset, fixture.crossProfile.drawOffset);
        assert.deepEqual(cropped.rootLocal, fixture.crossProfile.rootLocal);
        assert.ok(Math.abs(cropped.draw.width - fixture.crossProfile.relativeDraw.width)
            < fixture.numbers.numericTolerance);
        assert.ok(Math.abs(cropped.draw.height - fixture.crossProfile.relativeDraw.height)
            < fixture.numbers.numericTolerance);
        stage.dispose();
        SetLiveSpriteRigOverrides({ classes: {
            [fixture.crossProfile.otherClassId]:
                fixture.crossProfile.rig.classes[fixture.crossProfile.classId],
        }, actors: {} });
        stage = createAlternativeCardStage(fixture.crossProfile.otherClassId);
        await stage.ready;
        stage.setStance(fixture.strings.offensive);
        const crossClass = stage.currentArt.receipt;
        assert.deepEqual(crossClass.logical, cropped.logical);
        assert.deepEqual(crossClass.rootLocal, cropped.rootLocal);
        assert.equal(crossClass.draw.width, cropped.draw.width);
        assert.equal(crossClass.draw.height, cropped.draw.height);

    }
    finally
    {
        stage?.dispose();
        ResetLiveSpriteRigOverrides();
        resetArtTier();
        Object.assign(globalThis, saved);
    }
});
