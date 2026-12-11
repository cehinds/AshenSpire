import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { setImmediate } from 'node:timers/promises';
import fixture from './fixtures/player-source-preview.json' with { type: 'json' };
import sourceFixture from './fixtures/player-source-context.json' with { type: 'json' };
import classes from '../games/ashenspire/content/classes.json' with { type: 'json' };
import protocol from '../src/model/playerSourceContextProtocol.json' with { type: 'json' };
import { playerPlacementRules } from '../src/content/generated/playerPlacementRules.js';
import { playerFrameCalibration } from '../src/content/generated/playerFrameCalibration.js';
import { alternativeCardAnimations } from '../src/content/alternativeCardAnimations.js';
import { alternativeSelectedStances } from '../src/content/alternativeSelectedStances.js';
import {
    IsStudioPaintedEquipmentEnabled,
    SetStudioPaintedEquipmentOverride,
} from '../src/model/combatWeaponPresentation.js';
import { sampleSequence, SequenceFrameDurations } from '../src/model/alternativeCardAnimation.js';
import { ResolvePlayerFrameCalibration } from '../src/model/PlayerFrameCalibration.js';
import { CreateOriginalPlayerSourceContext } from '../src/ui/models/OriginalPlayerSourceContext.js';
import {
    PlayerPreviewDefaultGroups,
    PlayerPreviewProfileChoices,
} from '../src/ui/models/PlayerSourcePreviewModel.js';
import {
    CreatePlayerSourcePreview,
    PlayerSourcePreview,
} from '../src/ui/services/PlayerSourcePreview.js';
import { PlaceSpriteStudioFrame } from '../src/ui/models/SpriteStudioPlacementModel.js';
import sourcePreviewConfig from '../tools/score-studio/studio/workspace/sprites/spriteSourcePreviewConfig.json' with {
    type: 'json',
};
import { RegisterGameContent } from '../tools/score-studio/studio/gameSource.js';
import { BuildSpriteCatalog } from '../tools/score-studio/studio/workspace/sprites/spriteCatalogModel.js';

function sourceInputs()
{
    const calibration = structuredClone(playerFrameCalibration);
    const path = sourceFixture.candidate;
    const frame = calibration.frames[path];
    return {
        mode: protocol.modes.authoring,
        revision: sourceFixture.revisionA,
        rules: {
            ...structuredClone(playerPlacementRules),
            sourceSets: [{ id: sourceFixture.sourceSet, classId: fixture.rogue, members: [path] }],
            sourceSelections: {
                enabled: true,
                classes: { [fixture.rogue]: [sourceFixture.sourceSet] },
            },
        },
        calibration,
        availability: {
            sets: {
                [sourceFixture.sourceSet]: {
                    classId: fixture.rogue,
                    verified: true,
                    members: {
                        [path]: {
                            full: { path, sha256: frame.exportSha256 },
                            lite: {
                                path: frame.rasterVariants.lite.path,
                                sha256: frame.rasterVariants.lite.sha256,
                            },
                        },
                    },
                },
            },
        },
    };
}

test(fixture.titles.profiles, () =>
{
    const before = IsStudioPaintedEquipmentEnabled();
    SetStudioPaintedEquipmentOverride(true);
    try
    {
        for (const classId of fixture.classes)
        {
            const choices = PlayerPreviewProfileChoices(classId);
            const starter = choices.find(choice => choice.id === fixture.starter);
            const raw = choices.find(choice => choice.id === fixture.raw);
            assert.equal(starter.weaponProfile, classId === fixture.reaver ? fixture.pilot : null);
            assert.equal(starter.smashProfile, classId === fixture.reaver ? null : classId);
            assert.equal(raw.weaponProfile, null);
            assert.equal(raw.smashProfile, null);
            assert.equal(IsStudioPaintedEquipmentEnabled(), true);
        }
    }
    finally
    {
        SetStudioPaintedEquipmentOverride(before);
    }
});

test(fixture.titles.gallery, () =>
{
    const selected = structuredClone(alternativeSelectedStances);
    selected.weaponProfiles[fixture.extraProfile] = {
        classId: fixture.rogue,
        frames: { [fixture.offensive]: { path: fixture.extraPath } },
    };
    RegisterGameContent(fixture.contentKinds.classes, classes);
    RegisterGameContent(fixture.contentKinds.cardAnimations, alternativeCardAnimations);
    RegisterGameContent(fixture.contentKinds.selectedStances, selected);
    RegisterGameContent(fixture.contentKinds.enemyArt, {});
    RegisterGameContent(fixture.contentKinds.equipmentAnimations, {});
    RegisterGameContent(sourcePreviewConfig.contentKind, PlayerSourcePreview);
    const catalog = BuildSpriteCatalog();
    const paths = new Set(catalog.sprites.map(sprite => sprite.file));
    assert.ok(paths.has(fixture.oldOff));
    assert.ok(paths.has(fixture.extraPath));
    for (const definition of Object.values(selected.classes))
    {
        for (const frame of Object.values(definition.frames))
        {
            assert.ok(paths.has(frame.path));
        }
    }
    for (const classId of fixture.classes)
    {
        for (const profile of PlayerPreviewProfileChoices(classId))
        {
            const context = CreateOriginalPlayerSourceContext({ classId, ...profile });
            for (const frame of Object.values(context.assembly.frames))
            {
                assert.ok(paths.has(frame.path), frame.path);
            }
            for (const path of context.sourceContext.originalPaths)
            {
                assert.ok(paths.has(path), path);
            }
        }
    }
    assert.equal(
        catalog.sprites.filter(sprite => sprite.file === fixture.oldOff).length,
        fixture.one,
    );
});

test(fixture.titles.timing, () =>
{
    const context = CreateOriginalPlayerSourceContext({ classId: fixture.herald });
    const sequence = context.assembly.family.sequences[fixture.attack];
    assert.deepEqual(sequence.durations, fixture.weights);
    const { groups } = PlayerPreviewDefaultGroups(context, { speed: fixture.speed });
    const durations = groups[fixture.attack].frames.map(frame => frame.durationMs);
    assert.equal(
        durations.reduce((sum, duration) => sum + duration, fixture.zero),
        fixture.nativeTotalMs,
    );
    let start = fixture.zero;
    durations.forEach((duration, index) =>
    {
        const expected = fixture.nativeTotalMs * fixture.weights[index] / fixture.weightTotal;
        assert.ok(Math.abs(duration - expected) < fixture.epsilon);
        assert.equal(
            sampleSequence(sequence, start + duration / fixture.two, fixture.nativeTotalMs).index,
            index,
        );
        start += duration;
    });
});

test(fixture.titles.bank, async () =>
{
    let resolveRead;
    const waiting = new Promise(resolve =>
    {
        resolveRead = resolve;
    });
    const loaded = [];
    const released = new Map();
    const load = async descriptor =>
    {
        const calibration = playerFrameCalibration.frames[descriptor.canonicalPath];
        const native = calibration
            ? descriptor.variant === fixture.full
                ? calibration.nativeReferenceSize
                : calibration.rasterVariants.lite.nativeSize
            : fixture.native;
        const resource = {
            image: {
                path: descriptor.path,
                naturalWidth: native[fixture.zero],
                naturalHeight: native[fixture.one],
            },
            descriptor,
        };
        loaded.push(resource);
        return {
            resource,
            release: () =>
                released.set(resource, (released.get(resource) || fixture.zero) + fixture.one),
        };
    };
    const preview = CreatePlayerSourcePreview({
        classId: fixture.rogue,
        controllerOptions: {
            readInputs: async () => waiting,
            resolveUrl: path => path,
            loadOriginal: load,
            createCandidateLoader: () => load,
        },
    });
    assert.equal(preview.acquire(), undefined);
    const initial = preview.refresh();
    assert.equal(preview.acquire(), undefined);
    resolveRead(sourceInputs());
    await initial;
    assert.equal(preview.paintable, true);
    const owner = preview.acquire();
    const old = owner.context;
    assert.equal(old.rasterTier, fixture.full);
    const defaults = preview.defaults(old, { originStance: fixture.offensive });
    const frames = defaults.groups[fixture.attack].frames;
    assert.equal(frames[fixture.zero].file, sourceFixture.candidate);
    assert.equal(frames.at(-fixture.one).file, sourceFixture.candidate);
    assert.equal(old.rawReady.frame.path, sourceFixture.rawReady);
    const selection = {
        actorId: fixture.rogue,
        classId: fixture.rogue,
        sourceContext: old,
        groupOrigin: sourcePreviewConfig.groupOrigins.virtual,
        groupId: fixture.attack,
        group: defaults.groups[fixture.attack],
        defaultAliases: defaults.aliases[fixture.attack],
        frameIndex: fixture.zero,
        nativeSize: fixture.native,
    };
    const placed = PlaceSpriteStudioFrame(selection);
    assert.equal(placed.frame.path, sourceFixture.candidate);
    assert.equal(placed.image.path, sourceFixture.candidate);
    assert.equal(placed.reference.path, sourceFixture.rawReady);
    assert.equal(
        placed.receipt.native[fixture.zero],
        playerFrameCalibration.frames[sourceFixture.candidate].nativeReferenceSize[fixture.zero],
    );
    const explicit = PlaceSpriteStudioFrame({ ...selection, file: fixture.oldOff });
    assert.equal(explicit.frame.path, fixture.oldOff);
    assert.equal(explicit.preparedDefault, false);
    const mappedReady = {
        ...old,
        assembly: {
            ...old.assembly,
            frames: { ...old.assembly.frames, ready: placed.frame },
        },
    };
    const reference = PlaceSpriteStudioFrame({
        ...selection,
        sourceContext: mappedReady,
        reference: true,
    });
    assert.equal(reference.frame.path, sourceFixture.rawReady);
    assert.equal(reference.image.path, sourceFixture.rawReady);
    await preview.refresh(fixture.mobile);
    assert.equal(preview.current, old);
    assert.equal(owner.context, old);
    owner.release();
    assert.notEqual(preview.current, old);
    assert.equal(preview.current.rasterTier, fixture.light);
    owner.release();
    const finalOwner = preview.acquire();
    preview.dispose();
    finalOwner.release();
    assert.ok(loaded.every(resource => released.get(resource) === fixture.one));
});

test(fixture.titles.sampler, () =>
{
    const baseline = fixture.samplerBaseline;
    const source = readFileSync(new URL(baseline.path, import.meta.url), baseline.encoding);
    assert.equal(
        createHash(baseline.hashAlgorithm).update(source).digest(baseline.hashEncoding),
        baseline.sha256,
    );
    const sandbox = {};
    vm.runInNewContext(
        source.replace(baseline.exportPrefix, baseline.empty)
            + baseline.suffix,
        sandbox,
    );
    for (const classId of fixture.classes)
    {
        for (const profile of PlayerPreviewProfileChoices(classId))
        {
            const context = CreateOriginalPlayerSourceContext({ classId, ...profile });
            for (const sequence of Object.values(context.assembly.family.sequences))
            {
                const intervals = SequenceFrameDurations(sequence, fixture.nativeTotalMs);
                const times = [baseline.negativeDuration, fixture.zero, fixture.nativeTotalMs];
                let boundary = fixture.zero;
                for (const duration of intervals)
                {
                    times.push(boundary + duration / fixture.two);
                    boundary += duration;
                    times.push(boundary - fixture.epsilon, boundary, boundary + fixture.epsilon);
                }
                for (const hold of baseline.holdCases)
                {
                    for (const reduced of baseline.reducedCases)
                    {
                        for (
                            const duration of [
                                baseline.unplacedDuration,
                                baseline.negativeDuration,
                                fixture.nativeTotalMs,
                            ]
                        )
                        {
                            for (const elapsed of times)
                            {
                                const input = { ...sequence, hold };
                                const expected = sandbox.sampler(input, elapsed, duration, {
                                    reduced,
                                });
                                assert.deepEqual(
                                    sampleSequence(input, elapsed, duration, { reduced }),
                                    { ...expected },
                                );
                            }
                        }
                    }
                }
            }
        }
    }
});

test(fixture.titles.optionalDown, async () =>
{
    let completeDown;
    const down = new Promise(resolve =>
    {
        completeDown = resolve;
    });
    const preview = CreatePlayerSourcePreview({
        classId: fixture.rogue,
        controllerOptions: {
            readInputs: async () => sourceInputs(),
            resolveUrl: path => path,
            loadOriginal: async descriptor =>
            {
                if (descriptor.path === sourceFixture.terminalOriginal)
                {
                    await down;
                }
                return {
                    resource: {
                        image: {
                            naturalWidth: fixture.native[fixture.zero],
                            naturalHeight: fixture.native[fixture.one],
                        },
                    },
                    release()
                    {},
                };
            },
            createCandidateLoader: () => async () => ({
                resource: {
                    image: {
                        naturalWidth: fixture.native[fixture.zero],
                        naturalHeight: fixture.native[fixture.one],
                    },
                },
                release()
                {},
            }),
        },
    });
    await preview.refresh();
    const aliases = [fixture.defeated];
    assert.equal(preview.paintable, true);
    assert.equal(preview.canPaint({ defaultAliases: aliases }), false);
    assert.equal(preview.acquire({ defaultAliases: aliases }), undefined);
    const defaults = preview.defaults();
    const model = PlaceSpriteStudioFrame({
        actorId: fixture.rogue,
        sourceContext: preview.current,
        groupOrigin: sourcePreviewConfig.groupOrigins.virtual,
        groupId: fixture.defeated,
        group: defaults.groups[fixture.defeated],
        defaultAliases: aliases,
        frameIndex: fixture.zero,
    });
    assert.equal(model.frame.path, sourceFixture.terminalOriginal);
    assert.equal(Boolean(model.image), false);
    const owner = preview.acquire();
    const captured = preview.current;
    completeDown();
    await setImmediate();
    assert.equal(preview.current, captured);
    assert.equal(preview.canPaint({ defaultAliases: aliases }), false);
    owner.release();
    assert.equal(preview.canPaint({ defaultAliases: aliases }), true);
    assert.notEqual(preview.current, captured);
    preview.dispose();
});

test(fixture.titles.freshExplicit, () =>
{
    const context = CreateOriginalPlayerSourceContext({ classId: fixture.rogue });
    const before = ResolvePlayerFrameCalibration(playerFrameCalibration, fixture.oldOff);
    const fresh = structuredClone(context);
    const expectedScale = before.scale * sourceFixture.changedScale;
    fresh.calibration.frames[fixture.oldOff].scale = expectedScale;
    const placed = PlaceSpriteStudioFrame({
        actorId: fixture.rogue,
        sourceContext: fresh,
        groupOrigin: sourcePreviewConfig.groupOrigins.virtual,
        file: fixture.oldOff,
        nativeSize: fixture.native,
    });
    assert.equal(placed.preparedDefault, false);
    assert.equal(placed.frame.path, fixture.oldOff);
    assert.equal(placed.receipt.calibration.scale, expectedScale);
    assert.deepEqual(ResolvePlayerFrameCalibration(playerFrameCalibration, fixture.oldOff), before);
    assert.equal(placed.reference.path, context.rawReady.frame.path);
});
