import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { serve } from './serve.mjs';

import fixture from '../tests/fixtures/player-scale/scenarios.json' with { type: 'json' };
import protocol from './player-scale-protocol.json' with { type: 'json' };

const qaValues = fixture.codeValues;
const args = process.argv.slice(qaValues.argumentOffset);
const arg = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const out = resolve(arg(qaValues.outputFlag, qaValues.qaPlayerScaleOut));
const root = resolve(arg(qaValues.rootFlag, process.cwd()));
qaValues.hex = protocol.hashEncoding;
const { CARD_ANIMATION_ALIASES } = await import(pathToFileURL(
    join(root, fixture.cardCatalog.animationModule)));
qaValues.defend = CARD_ANIMATION_ALIASES.guard;
fixture.openingPreview.actionTriggers = Object.fromEntries(
    Object.entries(fixture.openingPreview.actionTriggers)
        .map(([intent, trigger]) => [intent, CARD_ANIMATION_ALIASES[trigger] || trigger]));
fixture.openingPreview.triggerStances = Object.fromEntries(
    Object.entries(fixture.openingPreview.triggerStances)
        .map(([trigger, stance]) => [CARD_ANIMATION_ALIASES[trigger] || trigger, stance]));
const assetRoot = arg(fixture.flags.assetRoot, undefined);
const previewPath = arg(fixture.flags.reactionArtPreview, null);
const reactionArtPreview = previewPath ? await loadReactionArtPreview(previewPath) : null;
const openingPreviewPath = arg(fixture.flags.sourceArtPreview,
    arg(fixture.flags.openingArtPreview, null));
const openingArtPreview = openingPreviewPath ? await loadOpeningArtPreview(openingPreviewPath) : null;
const captureDuration = Number(arg(fixture.flags.captureMs, fixture.captureMs));
const jobs = Math.max(1, Number(arg(fixture.flags.jobs, fixture.jobs)));
const baseline = args.includes(qaValues.baselineFlag);
const classes = arg(qaValues.classesFlag, baseline ? qaValues.reaver : fixture.classes.join(qaValues.listSeparator)).split(qaValues.listSeparator);
const actions = arg(qaValues.actionsFlag, baseline ? qaValues.strikeSweep : fixture.actions.map(a => a.id).join(qaValues.listSeparator)).split(qaValues.listSeparator)
    .map(intent => protocol.cliActionAliases[intent] || intent);
const modes = arg(qaValues.modesFlag, baseline ? qaValues.normal : fixture.modes.map(m => m.id).join(qaValues.listSeparator)).split(qaValues.listSeparator);
const repeats = Number(arg(qaValues.repeatFlag, qaValues.defaultRepeats));
const canonicalCounterCase = args.includes(fixture.flags.canonicalCounterCase);
const conditionalReaction = args.includes(fixture.flags.reactionCase);
const afterTurn = args.includes(qaValues.endTurnFlag) || conditionalReaction;
const neutralCase = args.includes(qaValues.neutralCaseFlag);
const defeatedCase = args.includes(qaValues.defeatedCaseFlag);
const interruptCase = args.includes(qaValues.interruptCaseFlag);
const skipCase = args.includes(fixture.flags.skipCase);
const unprofiledCase = args.includes(fixture.flags.unprofiledCase);
const sameFileGeometryCase = args.includes(fixture.flags.sameFileGeometryCase);
const outlineRefreshCase = args.includes(fixture.flags.outlineRefreshCase);
const pixelLock = args.includes(fixture.flags.pixelLock);
const canvasVideo = args.includes(fixture.flags.canvasVideo);
const lowOverheadVideo = args.includes(fixture.flags.lowOverheadVideo);
const requestedViewport = arg(fixture.flags.viewport, null);
const viewports = fixture.viewports.filter(viewport => !requestedViewport
    || [viewport.width, qaValues.x, viewport.height].join('') === requestedViewport);
if (!viewports.length)
{
    throw new Error(fixture.viewportError);
}
const compactCapture = args.includes(fixture.flags.compactCapture);
const cardCatalog = await resolveFixtureCards();
const startIntent = arg(qaValues.startWithFlag, '');
const startAction = fixture.actions.find(action => action.id
    === (protocol.cliActionAliases[startIntent] || startIntent));
if (args.includes(fixture.flags.resolveCardsOnly))
{
    await mkdir(out, { recursive: true });
    await writeFile(join(out, fixture.files.cardResolution),
        JSON.stringify(cardCatalog, null, qaValues.jsonIndent));
    process.exit(0);
}
const playwright = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || fixture.playwrightFallback));
const browser = await playwright.chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || fixture.chromeFallback,
    args: [qaValues.chromeNoSandboxFlag],
});
const server = await serve({ root, assetRoot, host: qaValues.loopbackHost, port: 0, open: false, quiet: true });
const base = [qaValues.http127001, (server.server.address().port)].join('');
await mkdir(out, { recursive: true });
const revision = execFileSync(qaValues.git, [qaValues.revParse, qaValues.headRef], { cwd: root, encoding: qaValues.utf8 }).trim();
const artPin = JSON.parse(await readFile(join(root, qaValues.artReleaseJson), qaValues.utf8));
const results = [];
const driverSha256 = createHash(qaValues.sha256)
    .update(await readFile(new URL(import.meta.url))).digest(qaValues.hex);
const fixtureSha256 = createHash(qaValues.sha256)
    .update(await readFile(new URL(fixture.cardCatalog.fixtureModule, import.meta.url)))
    .digest(qaValues.hex);

async function resolveFixtureCards()
{
    const configuration = fixture.cardCatalog;
    const { contentBundle } = await import(pathToFileURL(join(root, configuration.contentModule)));
    const { createRegistries } = await import(pathToFileURL(join(root, configuration.registriesModule)));
    const { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } =
        await import(pathToFileURL(join(root, configuration.profileModule)));
    const profile = resolveGameProfile(configuration.profile);
    const registries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);
    const sources = {};
    for (const [name, path] of Object.entries(configuration.sources))
    {
        const bytes = await readFile(join(root, path));
        const data = JSON.parse(bytes.toString(qaValues.utf8));
        sources[name] = {
            path,
            sha256: createHash(qaValues.sha256).update(bytes).digest(qaValues.hex),
            rows: Array.isArray(data) ? data : data.cards,
        };
    }
    const selections = [];
    for (const action of [...fixture.actions, ...Object.values(fixture.canonicalCounterCards)])
    {
        const query = action.cardQuery;
        const source = sources[query.source];
        const matches = source.rows.map(row => row.definition || row).filter(authored =>
        {
            const card = registries.cards.get(authored.id);
            const tags = card.tags || card.cardTags || [];
            return Object.entries(query.fields).every(([field, value]) => card[field] === value)
                && (!query.tagsExact || tags.length === query.tagsExact.length
                    && query.tagsExact.every(tag => tags.includes(tag)))
                && (query.tagsAll || []).every(tag => tags.includes(tag))
                && (query.tagsNone || []).every(tag => !tags.includes(tag))
                && card.effects.length === query.effects.length
                && query.effects.every((effect, index) => Object.entries(effect)
                    .every(([field, value]) => card.effects[index][field] === value))
                && (!Object.hasOwn(query, configuration.stanceField)
                    || (card.stanceTrigger?.stance || null) === query.stance);
        });
        if (matches.length !== 1)
        {
            throw new Error(JSON.stringify({ error: configuration.matchError, query,
                matches: matches.map(card => card.id) }));
        }
        const authored = matches[0];
        const card = registries.cards.get(authored.id);
        if (!card)
        {
            throw new Error(configuration.missingRegistryError);
        }
        action.card = card.id;
        action.cardSelection = {
            query,
            resolvedId: card.id,
            source: { path: source.path, sha256: source.sha256 },
            authoredSha256: createHash(qaValues.sha256)
                .update(JSON.stringify(authored)).digest(qaValues.hex),
            configuredSha256: createHash(qaValues.sha256)
                .update(JSON.stringify(card)).digest(qaValues.hex),
        };
        selections.push(action.cardSelection);
    }
    return { profileId: profile.id, profileHash: profile.hash, selections };
}

function playbackChecks(capture, classId, action, mode)
{
    const authored = (unprofiledCase ? fixture.expectedUnprofiledPhases : fixture.expectedPhases)[action.id]
        || fixture.expectedPhases[action.id];
    const expected = (authored?.[classId] || authored?.default || [])
        .map(pose => pose.replaceAll(qaValues.classPlaceholder, classId));
    const poses = capture.receipts.map(receipt => receipt.pose);
    const last = capture.receipts.at(-1);
    const lastActionMarker = capture.markers.filter(marker => marker.name === qaValues.targetClick).at(-1);
    const returnSample = capture.receipts.filter(receipt => receipt.now > lastActionMarker.now
        && (!capture.markers.some(marker => marker.name === qaValues.endTurnClick)
            || receipt.now < capture.markers.find(marker => marker.name === qaValues.endTurnClick).now))
        .at(-1);
    const played = (capture.events || []).filter(event => event.type === qaValues.cardPlayed
        && event.cardId === action.card);
    const playedIndex = capture.events.indexOf(played[0]);
    const counterIndex = capture.events.findIndex(event => event.type === fixture.events.counterTriggered
        && event.sourceId !== qaValues.player);
    const staggerIndex = capture.events.findIndex(event => event.type === fixture.events.playerStaggered);
    const resolvedIndex = capture.events.findIndex(event => event.type === fixture.events.cardResolved
        && event.cardId === action.card);
    const conditionalAction = conditionalReaction ? fixture.conditionalReactions[action.id].action : null;
    const reactionGroup = Object.values(capture.openingPreview?.effectiveGroups || {})
        .find(group => group.triggers.includes(conditionalAction));
    const requiresReactionOverride = capture.openingPreview?.classEntries.some(entry =>
        entry.groupTriggers?.includes(conditionalAction));
    const lastReactionFrame = capture.receipts.filter(receipt => conditionalAction
        && receipt.art?.receipt?.reaction.kind === conditionalAction).at(-1);
    const counterAction = action.returnAction || fixture.actionIds.counter;
    const counterFrames = capture.receipts.filter(receipt => receipt.presentation?.action === counterAction);
    const lastCounterFrame = counterFrames.at(-1);
    const counterGroup = Object.values(capture.openingPreview?.effectiveGroups || {})
        .find(group => group.triggers.includes(counterAction));
    const expectedDefeatedPath = capture.openingPreview?.classEntries
        .find(entry => entry.reaction === fixture.poses.defeated)?.runtimeId
        || capture.reactionPreview?.entries.find(entry => entry.reaction === fixture.poses.defeated)?.runtimeId
        || fixture.defaultDefeatedPaths[classId];
    const phaseCoverage = mode.id === qaValues.reduced || mode.id === qaValues.overlay || skipCase || interruptCase || capture.openingPreview?.hasActionOverride
        ? { skipped: true, reason: mode.id === qaValues.reduced ? qaValues.motionIntentionallySuppressed
            : capture.openingPreview?.hasActionOverride ? fixture.reasons.openingSourcePreview
                : interruptCase ? fixture.reasons.counterInterruption
                : skipCase ? fixture.reasons.intentionalSkip
                : qaValues.customStudioSequenceReportsImagePaths }
        : { pass: expected.every(pose => poses.includes(pose)),
            missing: expected.filter(pose => !poses.includes(pose)), expected };
    const sameFileFrames = (capture.canvasRecording?.frames || []).filter(frame =>
        frame.drawReceipt.path === fixture.sameFileGeometry.file
            && frame.drawReceipt.override.groupId === capture.overlay?.effectiveGroup?.groupId);
    const firstGeometry = sameFileFrames.find(frame => frame.drawReceipt.override.frameIndex === 0);
    const secondGeometry = sameFileFrames.find(frame => frame.drawReceipt.override.frameIndex === 1);
    const previewTiming = Object.entries(capture.openingPreview?.originalTimings || {}).flatMap(([trigger, timing]) =>
    {
        const [groupId, group] = Object.entries(capture.openingPreview.effectiveGroups)
            .find(([, group]) => group.triggers.includes(trigger)) || [];
        const observed = capture.receipts.filter(receipt => receipt.art?.receipt?.override.groupId === groupId
            && (receipt.presentation?.action === trigger || receipt.art?.receipt?.reaction.kind === trigger));
        if (!observed.length) return [];
        const totals = [...new Set(observed.map(receipt => receipt.art.receipt.reaction.kind === trigger
            ? receipt.art.receipt.reaction.poseDurationMs : receipt.presentation.duration))];
        const expectedFrameSum = group.frames.reduce((sum, frame) => sum + frame.durationMs, 0);
        const pass = Math.abs(expectedFrameSum - timing.totalMs)
                <= fixture.openingPreview.timingToleranceMs * group.frames.length
            && totals.every(total => Math.abs(total - timing.totalMs)
                <= fixture.openingPreview.timingToleranceMs * group.frames.length)
            && observed.every(receipt => Math.abs(receipt.art.receipt.override.effectiveFrameDurationMs
                - group.frames[receipt.art.receipt.override.frameIndex].durationMs)
                <= fixture.openingPreview.timingToleranceMs);
        return [{ trigger, pass, expectedTotalMs: timing.totalMs, actualTotalsMs: totals, expectedFrameSum }];
    });
    return {
        previewNativeTiming: capture.openingPreview ? { pass: previewTiming.every(row => row.pass), rows: previewTiming } : null,
        sourceStable: capture.sourceStable,
        configuredCardCatalog: { pass: capture.initialProfileHash === cardCatalog.profileHash,
            expectedProfileHash: cardCatalog.profileHash,
            actualProfileHash: capture.initialProfileHash },
        cardDispatch: { pass: played.length >= repeats, count: played.length, expected: repeats },
        phaseCoverage,
        finalActionReturn: { pass: !!returnSample && !returnSample.busy
            && (interruptCase ? staggerIndex >= 0 : !!returnSample.stance), pose: returnSample?.pose, stance: returnSample?.stance },
        neutralReturn: neutralCase ? { pass: last.pose === qaValues.ready && !last.busy
            && !last.stance && capture.events.some(event => event.type === qaValues.poiseBroken
                && event.targetId === qaValues.player), pose: last.pose } : null,
        defeated: defeatedCase ? { pass: capture.events.some(event => event.type === fixture.events.combatEnd
            && event.victory === false) && capture.last.hp === 0
                && capture.receipts.some(receipt => receipt.rest === fixture.poses.defeated && receipt.art)
                && (!canvasVideo || (capture.canvasRecording?.frames || []).some(frame => frame.pose === fixture.poses.defeated
                    && frame.drawReceipt.path === expectedDefeatedPath)),
            expectedPath: expectedDefeatedPath,
            observedPaths: [...new Set((capture.canvasRecording?.frames || []).filter(frame =>
                frame.pose === fixture.poses.defeated).map(frame => frame.drawReceipt.path))],
            defeatedArtObserved: capture.receipts.some(receipt => receipt.rest === fixture.poses.defeated
                && receipt.art) }
            : null,
        conditionalReaction: conditionalReaction ? {
            pass: capture.events.some(event => event.type === fixture.conditionalReactions[action.id].eventType
                && event.targetId === qaValues.player
                && (action.id === fixture.actionIds.guard
                    ? event.amount === event.blocked && event.amount > 0
                    : event.evadeActive && event.missReason === fixture.conditionalEvadeReason))
                && (capture.canvasRecording?.frames || []).some(frame =>
                    frame.drawReceipt?.reaction?.kind === fixture.conditionalReactions[action.id].action
                    || frame.presentation?.action === fixture.conditionalReactions[action.id].action)
                && (!requiresReactionOverride || !!reactionGroup
                    && reactionGroup.frames.every(expected => (capture.canvasRecording?.frames || []).some(frame =>
                        frame.drawReceipt.reaction.kind === conditionalAction
                            && frame.drawReceipt.path === expected.file)))
                && !!lastReactionFrame && last.now > lastReactionFrame.now && !last.busy
                && !last.presentation?.action,
            finalBusy: last.busy, finalPose: last.pose, finalStance: last.stance,
            lastReactionFrameAt: lastReactionFrame?.now,
            expectedFiles: reactionGroup?.frames.map(frame => frame.file),
            expectedAction: fixture.conditionalReactions[action.id].action,
            observedActions: [...new Set((capture.canvasRecording?.frames || []).map(frame =>
                frame.drawReceipt?.reaction?.kind || frame.presentation?.action))],
        } : null,
        counterReturn: afterTurn && action.id === fixture.actionIds.counter
            ? { pass: capture.events.some(event => event.type === fixture.events.counterTriggered
                && event.sourceId === qaValues.player)
                && (!action.returnAction || (capture.canvasRecording?.frames || []).some(frame =>
                    frame.drawReceipt?.reaction?.playingAction === action.returnAction))
                && !!lastCounterFrame && last.now > lastCounterFrame.now && !last.busy
                && !last.presentation?.action
                && (!counterGroup || counterGroup.frames.every(frame => capture.receipts.some(receipt =>
                    receipt.now >= counterFrames[0].now && receipt.art?.receipt?.path === frame.file))),
                finalBusy: last.busy, finalPose: last.pose, finalStance: last.stance,
                finalAction: last.presentation?.action, lastCounterFrameAt: lastCounterFrame?.now,
                expectedAction: action.returnAction,
                observedActions: [...new Set((capture.canvasRecording?.frames || []).map(frame =>
                    frame.drawReceipt?.reaction?.playingAction))] } : null,
        reactionDuringCard: interruptCase ? {
            pass: playedIndex >= 0 && counterIndex > playedIndex && staggerIndex > counterIndex
                && resolvedIndex > staggerIndex,
            eventIndices: { cardPlayed: playedIndex, counter: counterIndex, staggered: staggerIndex, cardResolved: resolvedIndex },
            observedPoses: capture.poses,
            visualLifecycle: {
                actionFramesWithBrokenModel: capture.receipts.filter(receipt => receipt.presentation?.action
                    && receipt.combat?.stance?.broken).length,
                hitFramesDuringAction: capture.receipts.filter(receipt => receipt.presentation?.action
                    && receipt.art?.receipt?.reaction?.hitActive).length,
                firstHitAt: capture.receipts.find(receipt => receipt.art?.receipt?.reaction?.hitActive)?.now,
                lastActionAt: capture.receipts.filter(receipt => receipt.presentation?.action).at(-1)?.now,
                note: fixture.reasons.queuedCombatReaction,
            },
        } : null,
        playbackInterruption: skipCase ? {
            pass: capture.markers.some(marker => marker.name === fixture.markers.skip)
                && !!returnSample && !returnSample.busy,
        } : null,
        unprofiledSelection: unprofiledCase ? {
            pass: capture.unprofiledFixture.after.paintedEquipment
                && capture.unprofiledFixture.after.profiles.weaponProfile === null
                && capture.unprofiledFixture.after.profiles.smashProfile === null,
        } : null,
        bodyCanvasCoverage: canvasVideo ? {
            pass: capture.canvasRecording?.byteLength > 0
                && capture.poses.filter(Boolean).every(pose => (capture.canvasRecording?.frames || []).some(frame => frame.pose === pose))
                && capture.canvasRecording.dimensionMismatches.length === 0
                && (lowOverheadVideo || capture.canvasRecording.pixelSnapshots.every(snapshot => snapshot.rgbaEquality
                    || snapshot.maximumDifference <= fixture.canvasRecording.initialColorDifferenceLimit
                        && snapshot.alphaDifferences === 0)),
            pixelIdentityDeferred: lowOverheadVideo,
            comparisonMode: capture.canvasRecording.comparisonMode,
            observerNote: capture.canvasRecording.observerNote,
            qualifiedColorReadback: capture.canvasRecording.pixelSnapshots.filter(snapshot => snapshot.rgbaEquality === false),
            colorReadbackQualification: fixture.canvasRecording.colorReadbackQualification,
            stageAbsentSamples: capture.receipts.filter(receipt => !receipt.pose).length,
            canvasDimensionsStable: new Set(capture.canvasRecording.frames
                .map(frame => JSON.stringify([frame.width, frame.height]))).size === 1,
            note: capture.canvasRecording.observerNote,
        } : null,
        openingSourcePreview: capture.openingPreview ? {
            pass: (mode.id === qaValues.reduced || capture.openingPreview.expectedFiles.every(file =>
                capture.receipts.some(receipt => receipt.art?.receipt?.path === file)))
                && capture.openingPreview.annotation.replacements
                    .filter(entry => capture.openingPreview.expectedFiles.includes(entry.runtimeId))
                    .every(entry => Object.entries(capture.hashes).some(([path, hash]) =>
                        path.endsWith(entry.runtimeId) && hash === entry.exportSha256
                            || entry.liteRuntimeId && path.endsWith(entry.liteRuntimeId) && hash === entry.liteExportSha256)),
            expectedFiles: capture.openingPreview.expectedFiles,
            status: fixture.openingPreview.status,
        } : null,
        sameFileGeometry: sameFileGeometryCase ? {
            pass: fixture.sameFileGeometry.frames.every((frame, index) =>
                sameFileFrames.some(painted =>
                    painted.drawReceipt.override.frameIndex === index
                    && painted.drawReceipt.path === fixture.sameFileGeometry.file
                    && painted.drawReceipt.override.effectiveFrameDurationMs === frame.durationMs
                    && painted.drawReceipt.override.frameOffset.every((coordinate, axis) =>
                        Math.abs(coordinate - [frame.offsetX, frame.offsetY][axis])
                            <= fixture.sameFileGeometry.tolerance)))
                && !!firstGeometry && !!secondGeometry
                && Math.abs(secondGeometry.drawReceipt.draw.width / firstGeometry.drawReceipt.draw.width
                    - fixture.sameFileGeometry.frames[1].scale / fixture.sameFileGeometry.frames[0].scale)
                    <= fixture.sameFileGeometry.tolerance,
            requestedFrames: fixture.sameFileGeometry.frames,
            observedFrames: sameFileFrames.map(frame => ({
                frameIndex: frame.drawReceipt.override.frameIndex,
                frameOffset: frame.drawReceipt.override.frameOffset,
                draw: frame.drawReceipt.draw, sha256: frame.sha256,
            })),
        } : null,
        customGroupPlayback: capture.overlay ? {
            pass: capture.overlay.effectiveGroup.frames.every(frame => capture.receipts.some(receipt =>
                receipt.art?.receipt?.path === frame.file
                    && receipt.art.receipt.override.groupId === capture.overlay.effectiveGroup.groupId)),
            groupId: capture.overlay.effectiveGroup.groupId,
        } : null,
        overrideReset: capture.overlay ? {
            pass: JSON.stringify(capture.overlayReset) === JSON.stringify(capture.overlay.before),
        } : null,
        noPageErrors: capture.errors.length === 0,
        noUiDispatchRejections: !capture.consoleMessages.some(message =>
            fixture.consoleUiRejectionPatterns.some(pattern => message.text.includes(pattern))),
        effectivePace: { pass: !mode.settings.animSpeed
            || mode.settings.animSpeed === capture.effectivePacing.animSpeed,
            requested: mode.settings.animSpeed, actual: capture.effectivePacing.animSpeed },
    };
}

async function loadOpeningArtPreview(path)
{
    if (!assetRoot)
    {
        throw new Error(fixture.openingPreview.assetRootRequiredError);
    }
    const bytes = await readFile(path);
    const annotations = JSON.parse(bytes);
    const folder = dirname(path);
    const entries = [];
    for (const annotation of annotations.entries || [annotations])
    {
        const manifest = JSON.parse(await readFile(annotation.exportManifestAbsolutePath || join(folder,
            annotation.exportManifest || fixture.openingPreview.exportsFile)));
        const manifestEntry = manifest.entries.find(entry => entry.sourceSha256 === annotation.sourceSha256
            && (!annotation.runtimeId || entry.runtimeId === annotation.runtimeId
                || entry.exports?.some(exported => exported.runtimeId === annotation.runtimeId)));
        const exported = manifestEntry.runtimeId ? manifestEntry
            : manifestEntry.exports.find(exported => exported.runtimeId === annotation.runtimeId) || manifestEntry.exports[0];
        const sourceBytes = await readFile(annotation.sourceAbsolutePath || join(folder, annotation.source));
        const sourceSha256 = createHash(qaValues.sha256).update(sourceBytes).digest(qaValues.hex);
        const exportBytes = await readFile(join(assetRoot, fixture.openingPreview.pack, exported.runtimeId));
        const exportSha256 = createHash(qaValues.sha256).update(exportBytes).digest(qaValues.hex);
        if (sourceSha256 !== annotation.sourceSha256 || sourceSha256 !== manifestEntry.sourceSha256
            || exportSha256 !== exported.sha256)
        {
            throw new Error(fixture.openingPreview.changedSourceError);
        }
        if (annotation.rootLogical?.length !== fixture.openingPreview.coordinateCount
            || !annotation.rootLogical.every(Number.isFinite) || !(annotation.scale > 0))
        {
            throw new Error(fixture.openingPreview.invalidAnnotationError);
        }
        let mobile = null;
        if (annotation.mobileExportManifestAbsolutePath)
        {
            const manifest = JSON.parse(await readFile(annotation.mobileExportManifestAbsolutePath));
            mobile = manifest.entries.find(entry => entry.runtimeId === exported.runtimeId);
            const bytes = await readFile(join(assetRoot, fixture.openingPreview.pack, mobile.liteRuntimeId));
            if (createHash(qaValues.sha256).update(bytes).digest(qaValues.hex) !== mobile.liteSha256)
            {
                throw new Error(fixture.openingPreview.changedSourceError);
            }
        }
        entries.push({ ...annotation, runtimeId: exported.runtimeId, exportSha256: exported.sha256,
            liteRuntimeId: mobile?.liteRuntimeId, liteExportSha256: mobile?.liteSha256,
            mobileNativeSize: mobile?.liteNativeSize,
            nativeSize: exported.nativeSize || exported.nativeDimensions, status: fixture.openingPreview.status,
            annotationsPath: resolve(path),
            annotationsSha256: createHash(qaValues.sha256).update(bytes).digest(qaValues.hex) });
    }
    return { ...entries[0], replacements: entries,
        placementMode: annotations.placementMode || fixture.openingPreview.offsetPlacement };
}

async function applyOpeningArtPreview(page, classId, action)
{
    const classEntries = openingArtPreview.replacements.filter(entry => entry.classId === classId);
    if (!classEntries.length) return null;
    return page.evaluate(async ({ classId, action, annotation, entries, configuration }) =>
    {
        const qaValues = globalThis.playerScaleQa.codeValues;
        const rigs = await import('/src/model/spriteRigOverrides.js');
        const { playerPlacementRules } = await import('/src/content/generated/playerPlacementRules.js');
        const { PlayerFrameCalibration: playerFrameCalibration } = await import('/src/ui/models/PlayerFrameCalibration.js');
        const { alternativeCardAnimationFamily, cardSequenceTiming } = await import('/src/model/cardAnimationFamily.js');
        const { selectedWeaponSequence } = await import('/src/model/selectedWeaponSequences.js');
        const { actionPacing } = await import('/src/ui/animationPace.js');
        const { combatWeaponProfilesFor } = await import('/src/model/combatWeaponPresentation.js');
        const { figureSpec, gripOf } = await import('/src/model/loadout.js');
        const run = window.__combatRunForShot;
        const combat = window.__combat;
        const profiles = combatWeaponProfilesFor({ classId,
            armourId: figureSpec(combat.registries, run.loadout, classId).armourId,
            grip: gripOf(combat.registries, run.loadout, classId) });
        const family = alternativeCardAnimationFamily(classId, { ...profiles, placementRules: playerPlacementRules });
        const frames = family.frames || family.family.frames;
        const defaultRoot = [playerPlacementRules.logicalSize[0] * configuration.centerFraction,
            playerPlacementRules.stageRoot[1]];
        const calibrated = annotation.placementMode === configuration.calibratedPlacement;
        globalThis.playerScaleSourcePreview = { entries };
        const calibrationValidation = entries.map(entry =>
        {
            const actual = playerFrameCalibration(entry.runtimeId);
            const pass = !!actual && Math.abs(actual.scale - entry.scale) <= configuration.calibrationTolerance
                && actual.root?.every((coordinate, index) => Math.abs(coordinate - entry.rootLogical[index])
                    <= configuration.calibrationTolerance)
                && JSON.stringify(actual.head?.point) === JSON.stringify(entry.head?.point)
                && actual.exportSha256 === entry.exportSha256;
            if (calibrated && !pass) throw new Error(configuration.calibrationMismatchError);
            return { path: entry.runtimeId, pass, actual };
        });
        const replacementFor = path => entries.find(entry => entry.replacesPath === path);
        const fileFor = path => replacementFor(path)?.runtimeId || path;
        const makeFrame = (path, weight = 1, isContact = false) =>
        {
            const replacement = replacementFor(path);
            return { file: fileFor(path), weight, isContact,
                scale: replacement && !calibrated ? replacement.scale : 1,
                offsetX: replacement && !calibrated
                    ? (defaultRoot[0] - replacement.rootLogical[0]) * replacement.scale : 0,
                offsetY: replacement && !calibrated
                    ? (defaultRoot[1] - replacement.rootLogical[1]) * replacement.scale : 0 };
        };
        const sequencePaths = (trigger, sequence) => sequence.poses.map(pose => pose === qaValues.origin
            ? family.heldFrames[configuration.triggerStances[trigger] || trigger]?.path : frames[pose]?.path);
        const groups = {};
        const originalSequences = {};
        const originalTimings = {};
        const sequences = { ...family.family.sequences };
        for (const trigger of configuration.reactionTriggers)
        {
            sequences[trigger] ||= selectedWeaponSequence(trigger);
        }
        for (const [trigger, sequence] of Object.entries(sequences))
        {
            const paths = sequencePaths(trigger, sequence);
            if (paths.some(path => !path) || !paths.some(replacementFor)) continue;
            originalSequences[trigger] = sequence;
            const timing = cardSequenceTiming(sequence, actionPacing().spriteSpeed);
            const weightSum = sequence.durations.reduce((sum, weight) => sum + weight, 0);
            originalTimings[trigger] = timing;
            groups[configuration.actionGroupPrefix + trigger] = {
                poseScale: 1, lockIdlePixelScale: false, triggers: [trigger],
                frames: paths.map((path, index) => ({ ...makeFrame(path,
                    sequence.durations[index], index === sequence.impact),
                    durationMs: timing.totalMs * sequence.durations[index] / weightSum })),
            };
        }
        for (const [stance, held] of Object.entries(family.heldFrames))
        {
            if (!replacementFor(held.path) || Object.values(groups).some(group => group.triggers.includes(stance))) continue;
            groups[configuration.restGroupPrefix + stance] = { poseScale: 1, lockIdlePixelScale: false,
                triggers: [stance], frames: [makeFrame(held.path)] };
        }
        for (const entry of entries.filter(entry => entry.reaction === globalThis.playerScaleQa.poses.defeated))
        {
            groups[configuration.restGroupPrefix + entry.reaction] = { poseScale: 1, lockIdlePixelScale: false,
                triggers: [entry.reaction], frames: [{ file: entry.runtimeId,
                    scale: calibrated ? 1 : entry.scale,
                    offsetX: calibrated ? 0 : (defaultRoot[0] - entry.rootLogical[0]) * entry.scale,
                    offsetY: calibrated ? 0 : (defaultRoot[1] - entry.rootLogical[1]) * entry.scale }] };
        }
        const before = rigs.ActiveSpriteRigOverrides();
        const table = structuredClone(before);
        table.actors ||= {};
        table.actors[classId] = { ...table.actors[classId], classId, groups };
        rigs.SetLiveSpriteRigOverrides(table);
        const trigger = configuration.actionTriggers[action.id] || action.id;
        const sequence = family.family.sequences[trigger];
        const held = family.heldFrames[configuration.actionStances[action.id] || action.id];
        const expectedFiles = [...(sequence ? sequencePaths(trigger, sequence).filter(Boolean).map(fileFor) : []),
            ...(held ? [fileFor(held.path)] : [])];
        const actor = rigs.GetActorSpriteRig(classId, classId);
        const heldTriggerCollisions = Object.entries(family.heldFrames).flatMap(([stance, held]) =>
        {
            if (!replacementFor(held.path)) return [];
            const group = Object.values(groups).find(group => group.triggers.includes(stance));
            return group && group.frames[0].file !== fileFor(held.path)
                ? [{ stance, expectedHeldFile: fileFor(held.path), actualGroupFirstFile: group.frames[0].file }] : [];
        });
        return { annotation, heldTriggerCollisions, classEntries: entries, defaultRoot, before, applied: rigs.ActiveSpriteRigOverrides(),
            originalSequences, originalTimings, profiles, calibrated, calibrationValidation, expectedFiles,
            hasActionOverride: !!groups[configuration.actionGroupPrefix + trigger],
            effectiveGroups: actor.groups,
            status: configuration.status };
    }, { classId, action, annotation: openingArtPreview, entries: classEntries,
        configuration: fixture.openingPreview });
}

async function loadReactionArtPreview(path)
{
    const annotationsBytes = await readFile(path);
    const annotations = JSON.parse(annotationsBytes);
    const folder = dirname(path);
    const exportsBytes = await readFile(join(folder, fixture.preview.exportsFile));
    const exports = JSON.parse(exportsBytes);
    const entries = [];
    for (const annotation of annotations.entries)
    {
        const sourceBytes = await readFile(join(folder, annotation.source));
        const sourceSha256 = createHash(qaValues.sha256).update(sourceBytes).digest(qaValues.hex);
        if (sourceSha256 !== annotation.sourceSha256)
        {
            throw new Error(fixture.preview.changedSourceError);
        }
        const exported = exports.entries.find(entry => entry.classId === annotation.classId
            && entry.reaction === annotation.reaction).exports[0];
        const scale = fixture.preview.scaleOverrides[annotation.classId]?.[annotation.reaction]
            ?? annotation.scale;
        entries.push({ ...annotation, scale, annotatedScale: annotation.scale,
            runtimeId: exported.runtimeId, exportSha256: exported.sha256 });
    }
    return {
        annotationsPath: resolve(path),
        annotationsSha256: createHash(qaValues.sha256).update(annotationsBytes).digest(qaValues.hex),
        exportsSha256: createHash(qaValues.sha256).update(exportsBytes).digest(qaValues.hex),
        status: annotations.status,
        uncertainty: annotations.uncertainty,
        entries,
    };
}

async function applyReactionArtPreview(page, classId)
{
    const entries = reactionArtPreview.entries.filter(entry => entry.classId === classId);
    return page.evaluate(async ({ entries, configuration, uncertainty }) =>
    {
        const rigs = await import('/src/model/spriteRigOverrides.js');
        const { playerPlacementRules } = await import('/src/content/generated/playerPlacementRules.js');
        const defaultRoot = [playerPlacementRules.logicalSize[0] * configuration.centerFraction,
            playerPlacementRules.stageRoot[1]];
        globalThis.playerScaleReactionPreview = { entries, uncertainty };
        const groups = Object.fromEntries(entries.map(entry => [entry.reaction, {
            poseScale: 1,
            lockIdlePixelScale: false,
            triggers: configuration.triggers[entry.reaction],
            frames: [{ file: entry.runtimeId, scale: entry.scale,
                offsetX: (defaultRoot[0] - entry.rootLogical[0]) * entry.scale,
                offsetY: (defaultRoot[1] - entry.rootLogical[1]) * entry.scale,
                durationMs: configuration.durationMs }],
        }]));
        rigs.SetLiveSpriteRigOverrides({ classes: {}, actors: {
            [entries[0].classId]: { classId: entries[0].classId, groups },
        } });
        return { entries, defaultRoot, active: rigs.ActiveSpriteRigOverrides(),
            status: configuration.status };
    }, { entries, configuration: fixture.preview, uncertainty: reactionArtPreview.uncertainty });
}

async function sourceHashes()
{
    const hashes = {};
    for (const file of fixture.sourceFiles)
    {
        const bytes = await readFile(join(root, file)).catch(() => null);
        hashes[file] = bytes && createHash(qaValues.sha256).update(bytes).digest(qaValues.hex);
    }
    return hashes;
}

async function contactSheet(dir, capture)
{
    const phases = [];
    for (const receipt of capture.receipts)
    {
        const previous = phases.at(-1)?.at(-1);
        if (!previous || receipt.pose !== previous.pose || receipt.stance !== previous.stance
            || receipt.art?.src !== previous.art?.src)
        {
            phases.push([]);
        }
        phases.at(-1).push(receipt);
    }
    const transitions = phases.map(phase => phase[Math.floor(phase.length * qaValues.phaseMidpointFraction)]);
    const initialSprite = capture.receipts.find(receipt => receipt.sprite)?.sprite;
    const crop = initialSprite && {
        x: 0,
        y: Math.max(0, initialSprite.y - initialSprite.height / qaValues.cropVerticalPaddingDivisor),
        width: Math.min(capture.viewport.width, initialSprite.width * qaValues.cropWidthMultiplier),
        height: initialSprite.height * qaValues.cropHeightMultiplier,
    };
    const rows = transitions.map((receipt, index) =>
    {
        const epoch = (capture.timeOrigin + receipt.now) / qaValues.millisecondsPerSecond;
        const phaseBegin = (capture.timeOrigin + phases[index][0].now) / qaValues.millisecondsPerSecond;
        const phaseEnd = (capture.timeOrigin + (phases[index + 1]?.[0]?.now
            ?? capture.receipts.at(-1).now)) / qaValues.millisecondsPerSecond;
        const insidePhase = capture.screencast.filter(frame => frame.timestamp >= phaseBegin
            && frame.timestamp < phaseEnd);
        const candidates = insidePhase;
        const closest = candidates.reduce((best, frame) => !best
            || Math.abs(frame.timestamp - epoch) < Math.abs(best.timestamp - epoch) ? frame : best, null);
        return { src: closest?.file || null, observed: !!closest, phaseBegin, phaseEnd,
            receiptNow: receipt.now, cdpTimestamp: closest?.timestamp, caption:
            [(!closest ? qaValues.unobservedPhaseCaption : ''), (receipt.pose), qaValues.captionSeparator, (receipt.now.toFixed(1)), qaValues.msStance, (receipt.stance || qaValues.neutral)].join('') };
    });
    await writeFile(join(dir, fixture.files.frameSelections), JSON.stringify(rows, null, qaValues.jsonIndent));
    const fullRows = rows.map(row => (row.observed
            ? [qaValues.fullPanelImageOpen, (row.src), qaValues.figcaption].join('')
            : qaValues.missingPhaseFigureOpen)
            + row.caption + [qaValues.figcaptionFigure].join(''));
    await writeFile(join(dir, qaValues.contactSheetHtml), qaValues.doctypeHtmlMetaCharsetUtf8
        + [qaValues.title, (capture.id), qaValues.sheetBodyStyle].join('')
        + qaValues.fullSheetGridStyle
        + [qaValues.sheetHeadingOpen, (capture.id), qaValues.h1Main, (fullRows.join('')), qaValues.htmlMainClose].join(''));
    const sheet = await browser.newPage({ viewport: { width: qaValues.sheetViewportWidth, height: qaValues.sheetViewportHeight } });
    try
    {
        await sheet.goto(pathToFileURL(join(dir, qaValues.contactSheetHtml)).href);
        await sheet.screenshot({ path: join(dir, qaValues.contactSheetPng), fullPage: true });
        if (crop)
        {
            const imageScale = qaValues.detailPanelWidth / crop.width;
            const detailRows = rows.map(row => row.observed
                ? [qaValues.detailPanelImageOpen, (row.src), qaValues.htmlAttributeClose].join('')
                    + [qaValues.divFigcaption, (row.caption), qaValues.figcaptionFigure].join('')
                : qaValues.missingPhaseFigureOpen + row.caption + qaValues.figcaptionFigure);
            await writeFile(join(dir, qaValues.contactSheetDetailHtml), qaValues.doctypeHtmlMetaCharsetUtf8
                + [qaValues.title, (capture.id), qaValues.sheetBodyStyle].join('')
                + qaValues.detailSheetGridStyle
                + [qaValues.detailCropHeightStyle, (crop.height * imageScale), qaValues.cssRuleEnd].join('')
                + [qaValues.detailImageWidthStyle, (capture.viewport.width * imageScale), qaValues.cssDeclarationEnd].join('')
                + [qaValues.left, (-crop.x * imageScale), qaValues.pxTop, (-crop.y * imageScale), qaValues.cssRuleEnd].join('')
                + [qaValues.sheetHeadingOpen, (capture.id), qaValues.detailHeadingClose].join('')
                + [qaValues.htmlMainOpen, (detailRows.join('')), qaValues.htmlMainClose].join(''));
            await sheet.goto(pathToFileURL(join(dir, qaValues.contactSheetDetailHtml)).href);
            await sheet.screenshot({ path: join(dir, qaValues.contactSheetDetailPng), fullPage: true });
        }
    }
    finally
    {
        await sheet.close();
    }
}

async function installRecorder(page)
{
    await page.evaluate(async ({ videoEnabled, lowOverheadVideo }) =>
    {
        const qaValues = globalThis.playerScaleQa.codeValues;
        const { stageFor } = await import('/src/ui/services/PoseAnimator.js');
        const { playerPlacementRules } = await import('/src/content/generated/playerPlacementRules.js');
        const receipts = [];
        const images = {};
        const alphaCache = new WeakMap();
        let stopped = false;
        const bodyFrames = [];
        const chunks = [];
        const recordingConfiguration = globalThis.playerScaleQa.canvasRecording;
        let recorder;
        let stream;
        let lastBodySignature;
        let recordedStageElement;
        let onBodyPaint;
        let onBodyDispose;
        let mirrorCanvas;
        let mirrorContext;
        let sourceSerial = 0;
        let lastVideoSource;
        const sourceCanvasIds = new WeakMap();
        const disposedCanvases = new WeakSet();
        const mismatchSignatures = new Set();
        const recording = { enabled: videoEnabled, method: recordingConfiguration.mirrorMethod,
            pixelIdentityDeferred: lowOverheadVideo,
            comparisonMode: lowOverheadVideo ? recordingConfiguration.deferredComparisonMode
                : recordingConfiguration.standardComparisonMode,
            observerNote: lowOverheadVideo ? recordingConfiguration.deferredComparisonNote
                : recordingConfiguration.note,
            sourceEvents: [], pixelSnapshots: [], dimensionMismatches: [] };
        if (videoEnabled)
        {
            const sprite = document.querySelector(qaValues.combatantPlayerSprite);
            recordedStageElement = sprite?.querySelector(globalThis.playerScaleQa.selectors.actualStage);
            const stage = stageFor(recordedStageElement || sprite);
            const canvas = stage.currentArt.canvas;
            mirrorCanvas = document.createElement(playerPlacementRules.canvasTag);
            mirrorCanvas.width = canvas.width;
            mirrorCanvas.height = canvas.height;
            mirrorContext = mirrorCanvas.getContext(playerPlacementRules.canvasContext);
            mirrorContext.globalCompositeOperation = recordingConfiguration.copyCompositeOperation;
            stream = mirrorCanvas.captureStream(recordingConfiguration.streamFrameRate);
            recorder = new MediaRecorder(stream, { mimeType: recordingConfiguration.mimeType,
                videoBitsPerSecond: recordingConfiguration.videoBitsPerSecond });
            recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
            recorder.start(recordingConfiguration.chunkMs);
            Object.assign(recording, { startedAt: performance.now(), width: canvas.width,
                height: canvas.height, trackSettings: stream.getVideoTracks()[0].getSettings(),
                mimeType: recorder.mimeType });
        }
        const rect = (element) =>
        {
            if (!element) return null;
            const box = element.getBoundingClientRect();
            return { x: box.x, y: box.y, width: box.width, height: box.height };
        };
        function alphaFacts(canvas, signature)
        {
            if (lowOverheadVideo)
            {
                return { deferred: true, reason: recordingConfiguration.deferredComparisonNote };
            }
            const cached = alphaCache.get(canvas);
            if (cached?.signature === signature)
            {
                return cached.facts;
            }
            const pixels = canvas.getContext(globalThis.playerScaleQa.geometry.canvasContext)
                .getImageData(0, 0, canvas.width, canvas.height).data;
            let left = canvas.width;
            let top = canvas.height;
            let right = 0;
            let bottom = 0;
            let count = 0;
            for (let index = globalThis.playerScaleQa.geometry.alphaChannel;
                index < pixels.length; index += globalThis.playerScaleQa.geometry.channels)
            {
                if (pixels[index] < globalThis.playerScaleQa.geometry.alphaFloor)
                {
                    continue;
                }
                const pixel = (index - globalThis.playerScaleQa.geometry.alphaChannel)
                    / globalThis.playerScaleQa.geometry.channels;
                const x = pixel % canvas.width;
                const y = Math.floor(pixel / canvas.width);
                left = Math.min(left, x);
                top = Math.min(top, y);
                right = Math.max(right, x + 1);
                bottom = Math.max(bottom, y + 1);
                count += 1;
            }
            const box = rect(canvas);
            const facts = { opaquePixels: count, nativeBounds: count ? [left, top, right, bottom] : null,
                screenBounds: count && box ? {
                    x: box.x + left * box.width / canvas.width,
                    y: box.y + top * box.height / canvas.height,
                    width: (right - left) * box.width / canvas.width,
                    height: (bottom - top) * box.height / canvas.height,
                } : null };
            alphaCache.set(canvas, { signature, facts });
            return facts;
        }
        function currentSource()
        {
            const sprite = document.querySelector(qaValues.combatantPlayerSprite);
            const element = sprite?.querySelector(globalThis.playerScaleQa.selectors.actualStage);
            const stage = stageFor(element || sprite);
            return { sprite, element, stage, art: stage?.currentArt };
        }
        function copyCurrentCanvas(now, source = currentSource())
        {
            const canvas = source.art?.canvas;
            const active = !!canvas && source.element?.isConnected && canvas.isConnected
                && !disposedCanvases.has(canvas);
            if (active && !sourceCanvasIds.has(canvas)) sourceCanvasIds.set(canvas, ++sourceSerial);
            const id = active ? sourceCanvasIds.get(canvas) : null;
            if (lastVideoSource !== id)
            {
                recording.sourceEvents.push({ now, kind: active ? recordingConfiguration.sourceChangedKind
                    : recordingConfiguration.sourceAbsentKind, sourceCanvasId: id,
                    width: canvas?.width, height: canvas?.height,
                    stageConnected: source.element?.isConnected, canvasConnected: canvas?.isConnected });
                lastVideoSource = id;
            }
            mirrorContext.clearRect(0, 0, mirrorCanvas.width, mirrorCanvas.height);
            const dimensionsMatch = active && canvas.width === mirrorCanvas.width && canvas.height === mirrorCanvas.height;
            if (active && !dimensionsMatch)
            {
                const signature = JSON.stringify([id, canvas.width, canvas.height]);
                if (!mismatchSignatures.has(signature))
                {
                    mismatchSignatures.add(signature);
                    recording.dimensionMismatches.push({ now, sourceCanvasId: id,
                        source: [canvas.width, canvas.height], recording: [mirrorCanvas.width, mirrorCanvas.height] });
                }
            }
            if (dimensionsMatch) mirrorContext.drawImage(canvas, 0, 0);
            stream.getVideoTracks()[0].requestFrame?.();
            return { ...source, sourceCanvasId: id, dimensionsMatch };
        }
        function record(now)
        {
            const source = currentSource();
            const { sprite, stage, art } = source;
            if (videoEnabled) copyCurrentCanvas(now, source);
            const image = art?.image;
            const canvasRect = rect(art?.canvas);
            const annotation = (globalThis.playerScaleReactionPreview?.entries
                || globalThis.playerScaleSourcePreview?.entries)?.find(entry => entry.runtimeId === art?.receipt?.path);
            const referenceSize = annotation?.head?.nativeSize || annotation?.nativeSize || annotation?.nativeDimensions;
            const projectNative = point =>
            {
                const stage = [art.left + point[0] * art.width / referenceSize[0],
                    art.top + point[1] * art.height / referenceSize[1]];
                return { stage, screen: [
                    canvasRect.x + stage[0] * canvasRect.width / art.canvas.width,
                    canvasRect.y + stage[1] * canvasRect.height / art.canvas.height,
                ] };
            };
            const anatomicalEvidence = annotation && {
                status: annotation.status,
                sourceSha256: annotation.sourceSha256,
                supportMeaning: annotation.rootMeaning,
                supportRoot: projectNative(annotation.rootNative),
                uncertainty: annotation.uncertainty || globalThis.playerScaleReactionPreview?.uncertainty,
                pointReferenceNativeSize: referenceSize,
                features: (annotation.features || []).filter(feature => Array.isArray(feature.candidateNativeEndpoints))
                    .map(feature =>
                {
                    const endpoints = feature.candidateNativeEndpoints.map(projectNative);
                    const stageLength = Math.hypot(
                        endpoints[0].stage[0] - endpoints[1].stage[0],
                        endpoints[0].stage[1] - endpoints[1].stage[1],
                    );
                    return { id: feature.id, confidence: feature.confidence,
                        excluded: feature.excluded, endpoints, stageLength,
                        screenLength: Math.hypot(
                            endpoints[0].screen[0] - endpoints[1].screen[0],
                            endpoints[0].screen[1] - endpoints[1].screen[1],
                        ),
                        readyLogicalLength: feature.readyLogicalLength,
                        projectedRatioToReady: stageLength / feature.readyLogicalLength };
                }),
            };
            const sourceToScreen = art && canvasRect && [
                canvasRect.width / art.canvas.width * art.width / image.naturalWidth,
                canvasRect.height / art.canvas.height * art.height / image.naturalHeight,
            ];
            const root = art?.receipt?.root;
            const pointAt = (x, y) => ({
                x: canvasRect.x + x * canvasRect.width / art.canvas.width,
                y: canvasRect.y + y * canvasRect.height / art.canvas.height,
            });
            const semanticPoints = root && art.body && {
                root: pointAt(root[0], root[1]),
                bodyCenter: pointAt(root[0], (art.body.headY + art.body.feetY)
                    / globalThis.playerScaleQa.geometry.halfDivisor),
            };
            const hitTests = semanticPoints && Object.fromEntries(
                Object.entries(semanticPoints).map(([name, point]) =>
                {
                    const element = document.elementFromPoint(point.x, point.y);
                    const actor = element?.closest(globalThis.playerScaleQa.selectors.combatant);
                    return [name, { ...point, actorId: actor?.dataset.eid,
                        actorClasses: actor?.className, topElement: element?.tagName,
                        topClasses: element?.className }];
                }),
            );
            const outline = sprite?.querySelector(globalThis.playerScaleQa.selectors.outline);
            const frame = sprite?.closest(globalThis.playerScaleQa.selectors.combatant);
            const cellShapes = [...document.querySelectorAll(
                globalThis.playerScaleQa.selectors.nativeCellShapes)].map(shape =>
                {
                    const matrix = shape.getScreenCTM();
                    const localRoot = matrix && semanticPoints?.root
                        ? new DOMPoint(semanticPoints.root.x, semanticPoints.root.y)
                            .matrixTransform(matrix.inverse()) : null;
                    return { tag: shape.tagName, rect: rect(shape),
                        points: shape.getAttribute(globalThis.playerScaleQa.attributes.points),
                        path: shape.getAttribute(globalThis.playerScaleQa.attributes.path),
                        fill: shape.getAttribute(globalThis.playerScaleQa.attributes.fill),
                        rootInside: localRoot && Number.isFinite(localRoot.x)
                            && Number.isFinite(localRoot.y) ? shape.isPointInFill?.(localRoot) : null };
                });
            const paintSignature = JSON.stringify([image?.src, art?.left, art?.top,
                art?.width, art?.height, canvasRect]);
            const documentTransform = getComputedStyle(document.documentElement).transform;
            if (image?.src) images[image.src] = { width: image.naturalWidth, height: image.naturalHeight };
            receipts.push({
                now,
                pose: stage?.pose,
                stance: stage?.stance,
                rest: stage?.rest,
                busy: stage?.busy,
                presentation: stage?.presentation,
                art: art && {
                    src: image?.src, nativeWidth: image?.naturalWidth, nativeHeight: image?.naturalHeight,
                    left: art.left, top: art.top, width: art.width, height: art.height,
                    body: art.body, placement: art.placement, transform: art.transform,
                    receipt: art.receipt, sourceToScreen, semanticPoints, hitTests,
                    anatomicalEvidence,
                    canvas: rect(art.canvas), canvasWidth: art.canvas.width, canvasHeight: art.canvas.height,
                },
                sprite: rect(sprite),
                hud: rect(document.querySelector(qaValues.combatantPlayerTargetHudOverheadMeters)),
                meterTracks: [...document.querySelectorAll(
                    globalThis.playerScaleQa.selectors.meterTracks)].map(track => ({
                        rect: rect(track), resource: track.dataset.res,
                    })),
                target: rect(sprite?.closest(globalThis.playerScaleQa.selectors.combatant)),
                targetCard: rect(sprite?.closest(globalThis.playerScaleQa.selectors.combatant)
                    ?.querySelector(globalThis.playerScaleQa.selectors.targetCard)),
                nativeCellShapes: cellShapes,
                targetCellPolygon: frame?.dataset.targetHudCellPolygon,
                targetNativeHud: frame?.closest(globalThis.playerScaleQa.selectors.combat)
                    ?.dataset.targetHud,
                spriteOutline: sprite && { outline: getComputedStyle(sprite).outline,
                    filter: getComputedStyle(sprite).filter },
                outline: outline && { rect: rect(outline), classes: outline.className,
                    style: { border: getComputedStyle(outline).border,
                        outline: getComputedStyle(outline).outline,
                        transform: getComputedStyle(outline).transform,
                        transformOrigin: getComputedStyle(outline).transformOrigin,
                        display: getComputedStyle(outline).display,
                        visibility: getComputedStyle(outline).visibility },
                    sourceAlpha: art?.canvas && alphaFacts(art.canvas, paintSignature),
                    childCanvases: [...outline.querySelectorAll(
                        globalThis.playerScaleQa.selectors.canvas)].map(canvas => ({
                            rect: rect(canvas), width: canvas.width, height: canvas.height,
                            alpha: alphaFacts(canvas, paintSignature),
                        })) },
                outerTransform: { documentTransform,
                    formFactor: document.documentElement.dataset.formFactor,
                    viewPreset: document.documentElement.dataset.viewPreset,
                    spriteTransform: sprite && getComputedStyle(sprite).transform,
                    spriteZoom: sprite && getComputedStyle(sprite).zoom },
                combat: window.__combat && {
                    phase: window.__combat.phase,
                    hp: window.__combat.player.hp,
                    energy: window.__combat.player.energy,
                    stance: window.__combat.player.combatStance,
                    hand: window.__combat.piles.hand.map(card => card.instanceId),
                    enemyHp: window.__combat.enemies.map(enemy => enemy.hp),
                },
            });
            if (!stopped) requestAnimationFrame(record);
        }
        function captureBody(kind, source = currentSource())
        {
            if (stopped) return;
            const paintObservedAt = performance.now();
            const copied = copyCurrentCanvas(paintObservedAt, source);
            const { stage, art, element } = copied;
            const signature = JSON.stringify([copied.sourceCanvasId, stage?.pose, stage?.stance, art?.image?.src,
                art?.left, art?.top, art?.width, art?.height, art?.canvas.width, art?.canvas.height]);
            if (!art?.canvas || !copied.sourceCanvasId || signature === lastBodySignature) return;
            let pixelEquality = null;
            let differingBytes = null;
            let maximumDifference = null;
            let alphaDifferences = null;
            if (!lowOverheadVideo)
            {
                const sourcePixels = art.canvas.getContext(playerPlacementRules.canvasContext)
                    .getImageData(0, 0, art.canvas.width, art.canvas.height).data;
                const mirrorPixels = mirrorContext.getImageData(0, 0, mirrorCanvas.width, mirrorCanvas.height).data;
                pixelEquality = copied.dimensionsMatch && sourcePixels.length === mirrorPixels.length
                    && sourcePixels.every((value, index) => value === mirrorPixels[index]);
                differingBytes = 0;
                maximumDifference = 0;
                alphaDifferences = 0;
                if (!pixelEquality)
                {
                    sourcePixels.forEach((value, index) =>
                    {
                        const difference = Math.abs(value - mirrorPixels[index]);
                        if (!difference) return;
                        differingBytes += 1;
                        maximumDifference = Math.max(maximumDifference, difference);
                        if (index % globalThis.playerScaleQa.geometry.channels === globalThis.playerScaleQa.geometry.alphaChannel)
                            alphaDifferences += 1;
                    });
                }
            }
            recording.pixelSnapshots.push({ now: performance.now(), kind, pose: stage.pose,
                sourceCanvasId: copied.sourceCanvasId, rgbaEquality: pixelEquality,
                differingBytes, maximumDifference, alphaDifferences });
            bodyFrames.push({ now: performance.now(), paintObservedAt, kind, pose: stage.pose, stance: stage.stance,
                sourceCanvasId: copied.sourceCanvasId, stageConnected: element.isConnected,
                canvasConnected: art.canvas.isConnected, mirrorRgbaEquality: pixelEquality,
                presentation: stage.presentation, drawReceipt: structuredClone(art.receipt),
                canvasRect: rect(art.canvas), width: art.canvas.width, height: art.canvas.height,
                outerTransform: { documentTransform: getComputedStyle(document.documentElement).transform,
                    spriteTransform: getComputedStyle(element.parentElement).transform },
                dataUrl: art.canvas.toDataURL(recordingConfiguration.pngMimeType) });
            bodyFrames.at(-1).pngReadbackCompletedAt = performance.now();
            lastBodySignature = signature;
        }
        if (videoEnabled)
        {
            onBodyPaint = event =>
            {
                const source = currentSource();
                if (event.target === source.element) captureBody(recordingConfiguration.postPaintKind, source);
            };
            onBodyDispose = event =>
            {
                const source = currentSource();
                if (event.target !== source.element || !source.art?.canvas) return;
                disposedCanvases.add(source.art.canvas);
                recording.sourceEvents.push({ now: performance.now(), kind: recordingConfiguration.sourceDisposedKind,
                    sourceCanvasId: sourceCanvasIds.get(source.art.canvas) });
                copyCurrentCanvas(performance.now(), source);
            };
            document.addEventListener(playerPlacementRules.stagePaintEvent, onBodyPaint, true);
            document.addEventListener(playerPlacementRules.stageDisposeEvent, onBodyDispose, true);
            recording.stagePaintEvent = playerPlacementRules.stagePaintEvent;
            captureBody(recordingConfiguration.initialKind);
        }
        const inputEvents = [];
        const observeInput = event =>
        {
            if (!event.target.closest?.(qaValues.endTurn2)
                && event.key !== globalThis.playerScaleQa.endTurnControl.key) return;
            const button = document.querySelector(qaValues.endTurn2);
            inputEvents.push({ now: performance.now(), type: event.type, key: event.key,
                trusted: event.isTrusted, x: event.clientX, y: event.clientY,
                target: event.target.className, buttonDisabled: button?.disabled,
                buttonDataset: { ...button?.dataset }, phase: window.__combat.phase });
        };
        for (const type of globalThis.playerScaleQa.endTurnControl.eventTypes)
        {
            document.addEventListener(type, observeInput, true);
        }
        window.__playerScaleCapture = {
            receipts, images, inputEvents,
            stop: async () =>
            {
                stopped = true;
                for (const type of globalThis.playerScaleQa.endTurnControl.eventTypes)
                {
                    document.removeEventListener(type, observeInput, true);
                }
                if (!recorder) return recording;
                document.removeEventListener(playerPlacementRules.stagePaintEvent, onBodyPaint, true);
                document.removeEventListener(playerPlacementRules.stageDisposeEvent, onBodyDispose, true);
                recording.endFrameRequestedAt = performance.now();
                copyCurrentCanvas(recording.endFrameRequestedAt);
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                await new Promise(resolve => { recorder.onstop = resolve; recorder.stop(); });
                stream.getTracks().forEach(track => track.stop());
                const blob = new Blob(chunks, { type: recorder.mimeType });
                const dataUrl = await new Promise(resolve =>
                {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.readAsDataURL(blob);
                });
                return { ...recording, stoppedAt: performance.now(), byteLength: blob.size,
                    base64: dataUrl.split(recordingConfiguration.dataUrlSeparator)[1], bodyFrames };
            },
            markers: [],
            initialCombat: JSON.parse(JSON.stringify({ player: window.__combat.player,
                enemies: window.__combat.enemies, events: window.__combat.eventLog })),
        };
        requestAnimationFrame(record);
    }, { videoEnabled: canvasVideo, lowOverheadVideo });
}

async function applyReactionFixture(page, action)
{
    return page.evaluate(async ({ neutralCase, defeatedCase, interruptCase, reactionFixture, counterMode, reactionConfiguration }) =>
    {
        const qaValues = globalThis.playerScaleQa.codeValues;
        const combat = window.__combat;
        const before = JSON.parse(JSON.stringify({ player: combat.player, enemies: combat.enemies, gameProfile: combat.gameProfile }));
        if (neutralCase || defeatedCase || interruptCase)
        {
            if (neutralCase || interruptCase)
            {
                const { persistentPoiseMaximum } = await import('/src/model/combatRatings.js');
                const { resolveGameProfile } = await import('/src/model/gameProfile.js');
                const author = structuredClone(combat.gameProfile.author);
                author.modules ||= {};
                for (const [moduleId, settings] of Object.entries(reactionConfiguration.modules))
                {
                    Object.assign(author.modules[moduleId] ||= {}, settings);
                }
                combat.gameProfile = resolveGameProfile(author);
                window.__combatRunForShot.gameProfile = combat.gameProfile;
                combat.player.poiseMeter = { value: 0, max: 1 };
                combat.player.persistentPoise = { value: 1,
                    max: persistentPoiseMaximum(combat, combat.player) };
            }
            combat.player.block = 0;
            combat.player.wardBlock = 0;
            if (defeatedCase)
            {
                combat.player.hp = 1;
            }
            for (const enemy of combat.enemies)
            {
                enemy.intent = { ...enemy.intent, kind: qaValues.attack, ...reactionFixture };
                enemy.planDue = true;
                enemy.plannedMoves = [];
                enemy.skipNextTurn = false;
            }
        }
        if (interruptCase)
        {
            const { armCombatCounter, setCombatStance } = await import('/src/engine/combatMatchups.js');
            const enemy = combat.enemies[0];
            const carrier = structuredClone(reactionConfiguration.counterCarrier);
            setCombatStance(combat, enemy, carrier);
            armCombatCounter(combat, enemy, carrier, { mode: counterMode,
                payload: reactionConfiguration.counterPayload });
        }
        window.__renderCombatForShot();
        return { before, after: JSON.parse(JSON.stringify({
            player: combat.player, enemies: combat.enemies, gameProfile: combat.gameProfile,
        })) };
    }, { neutralCase, defeatedCase, interruptCase, reactionFixture: fixture.reactionFixture,
        counterMode: fixture.counterModes[action.id] || fixture.counterModes.default,
        reactionConfiguration: fixture.reactionConfiguration });
}

async function applyUnprofiledFixture(page)
{
    return page.evaluate(async configuration =>
    {
        const presentation = await import('/src/model/combatWeaponPresentation.js');
        const { configureArmamentKitPreview } = await import('/src/dev/armamentKitPreview.js');
        const { figureSpec, gripOf } = await import('/src/model/loadout.js');
        const run = window.__combatRunForShot;
        const combat = window.__combat;
        const before = { loadout: structuredClone(run.loadout),
            paintedEquipment: presentation.IsStudioPaintedEquipmentEnabled() };
        configureArmamentKitPreview(combat.registries, run, configuration.right, configuration.left);
        combat.loadout = run.loadout;
        presentation.SetStudioPaintedEquipmentOverride(true);
        window.__renderCombatForShot();
        const profiles = presentation.combatWeaponProfilesFor({ classId: run.class,
            armourId: figureSpec(combat.registries, run.loadout, run.class).armourId,
            grip: gripOf(combat.registries, run.loadout, run.class) });
        return { before, after: { loadout: structuredClone(run.loadout), profiles,
            paintedEquipment: presentation.IsStudioPaintedEquipmentEnabled() } };
    }, fixture.unprofiled);
}

async function applyOverlay(page, classId, action)
{
    return page.evaluate(async ({ classId, action, values }) =>
    {
        const qaValues = globalThis.playerScaleQa.codeValues;
        const { stageFor } = await import('/src/ui/services/PoseAnimator.js');
        const rigs = await import('/src/model/spriteRigOverrides.js');
        const familyModule = await import('/src/model/cardAnimationFamily.js');
        const { playerPlacementRules } = await import('/src/content/generated/playerPlacementRules.js');
        const { combatWeaponProfilesFor } = await import('/src/model/combatWeaponPresentation.js');
        const sprite = document.querySelector(qaValues.combatantPlayerSprite);
        const stage = stageFor(sprite?.querySelector(
            globalThis.playerScaleQa.selectors.actualStage) || sprite);
        const family = familyModule.alternativeCardAnimationFamily(classId, {
            ...combatWeaponProfilesFor({ classId }),
            placementRules: playerPlacementRules,
        });
        const trigger = { attack: qaValues.attack, guard: qaValues.defend, cast: qaValues.spell, counter: qaValues.counterPrepare }[action.id] || action.id;
        const sequence = family.family?.sequences?.[trigger] || family.sequences?.[trigger];
        const frames = family.frames || family.family?.frames || {};
        const originStance = { strike: qaValues.offensive, guard: qaValues.defensive, cast: qaValues.casting }[action.id]
            || action.id;
        const files = sequence?.poses?.map(pose => pose === qaValues.origin
            ? family.heldFrames[originStance]?.path : frames[pose]?.path).filter(Boolean)
            || [stage.currentArt.image.src.split(qaValues.assetsDisplay)[1]];
        const group = {
            poseScale: values.groupPoseScale,
            lockIdlePixelScale: values.lockIdlePixelScale,
            triggers: [trigger],
            frames: files.map((file, index) => ({
                file: file.startsWith(qaValues.assets) ? file : [qaValues.assetsDisplay2, (file)].join(''),
                durationMs: qaValues.overlayFrameDurationMs, scale: values.frameScale,
                offsetX: values.frameOffsetX, offsetY: values.frameOffsetY,
                isContact: index === sequence?.impact,
            })),
        };
        if (values.sameFileGeometry)
        {
            group.frames = values.sameFileGeometry.frames.map((frame, index) => ({
                ...frame, file: values.sameFileGeometry.file,
                isContact: index === values.sameFileGeometry.contactIndex,
            }));
        }
        const table = {
            classes: { [classId]: { combatScale: values.classCombatScale,
                anchorX: values.classAnchorX, anchorY: values.classAnchorY,
                groups: { fixtureClass: group } } },
            actors: { [classId]: { classId, combatScale: values.actorCombatScale,
                anchorX: values.actorAnchorX, anchorY: values.actorAnchorY,
                groups: { fixtureActor: group } } },
        };
        const before = rigs.ActiveSpriteRigOverrides();
        rigs.SetLiveSpriteRigOverrides(table);
        return { before, applied: rigs.ActiveSpriteRigOverrides(), trigger,
            effectiveActor: rigs.GetActorSpriteRig(classId, classId),
            effectiveGroup: rigs.GetActorTriggerOverride(classId, trigger, classId) };
    }, { classId, action, values: { ...fixture.overlay, lockIdlePixelScale: pixelLock,
        sameFileGeometry: sameFileGeometryCase ? fixture.sameFileGeometry : null } });
}

async function capture(classId, action, viewport, mode)
{
    const counterVariant = canonicalCounterCase && action.id === fixture.actionIds.counter
        ? fixture.canonicalCounterCards[classId] : null;
    action = { ...action, ...counterVariant };
    const sourceStart = await sourceHashes();
    const buildOrdinalStart = JSON.parse(await readFile(join(root, fixture.buildOrdinalFile), qaValues.utf8));
    const waitMs = Math.max(captureDuration, mode.captureMs || 0);
    const caseName = neutralCase ? qaValues.neutral2 : defeatedCase ? qaValues.defeated
        : interruptCase ? qaValues.interrupted : skipCase ? fixture.suffixes.skipped
            : afterTurn ? qaValues.enemyTurn : '';
    const startingStance = startAction ? [qaValues.startingStancePrefix, (startAction.id)].join('') : '';
    const familySuffix = unprofiledCase ? fixture.suffixes.unprofiled : '';
    const refreshSuffix = outlineRefreshCase ? fixture.suffixes.outlineRefresh : '';
    const lockSuffix = pixelLock ? fixture.suffixes.pixelLock : '';
    const openingSuffix = openingArtPreview ? (args.includes(fixture.flags.sourceArtPreview)
        ? fixture.openingPreview.sourcePreviewSuffix : fixture.openingPreview.suffix) : '';
    const id = [(classId), qaValues.caseSeparator, (action.id), qaValues.caseSeparator, (viewport.width), qaValues.x, (viewport.height), qaValues.caseSeparator, (mode.id), (caseName), (startingStance), familySuffix, refreshSuffix, lockSuffix, openingSuffix].join('');
    const dir = join(out, id);
    await mkdir(dir);
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1,
        hasTouch: fixture.emulateTouch && viewport.width <= fixture.phoneMaxWidth,
        reducedMotion: mode.reducedMotion || qaValues.noPreference });
    await context.addInitScript(value => { globalThis.playerScaleQa = value; }, fixture);
    const page = await context.newPage();
    const errors = [];
    const browserWarnings = [];
    const consoleMessages = [];
    page.on(qaValues.pageerror, error => errors.push(error.message));
    page.on(fixture.events.console, message =>
    {
        consoleMessages.push({ type: message.type(), text: message.text() });
        if (message.type() === fixture.events.error)
        {
            const text = message.text();
            const destination = fixture.consoleIgnorePatterns.some(pattern =>
                new RegExp(pattern).test(text)) ? browserWarnings : errors;
            destination.push(text);
        }
    });
    const setup = {
        player: { class: classId, maxHp: fixture.playerHp, hp: fixture.playerHp,
            maxStamina: fixture.energy, energy: fixture.energy, maxMana: fixture.mana,
            deck: [{ card: action.card, count: counterVariant?.singleCopy ? 1 : Math.max(qaValues.minimumDeckCopies, repeats + 1) },
                ...(startAction ? [{ card: startAction.card, count: 1 }] : [])],
            startingHand: [...(startAction ? [startAction.card] : []),
                ...Array.from({ length: counterVariant?.singleCopy ? 1 : Math.max(qaValues.minimumHandCopies, repeats) }, () => action.card)] },
        enemies: [{ enemy: fixture.enemy, count: 1, hp: fixture.enemyHp, maxHp: fixture.enemyHp }],
        seed: { mode: qaValues.fixed, value: fixture.seed },
    };
    const params = new URLSearchParams({ shot: qaValues.combat, fightSetup: JSON.stringify(setup),
        shotSettings: JSON.stringify(mode.settings) });
    if (mode.id === qaValues.overlay) params.set(qaValues.studioDebug, qaValues.enabledQueryValue);
    if (neutralCase) params.set(qaValues.shotMaxPoise, qaValues.enabledQueryValue);
    const url = [(base), qaValues.queryPrefix, (params)].join('');
    try
    {
        await page.goto(url, { timeout: qaValues.loadTimeoutMs });
        await page.waitForSelector(qaValues.endTurn2, { timeout: qaValues.loadTimeoutMs });
        await page.waitForFunction(() => { const qaValues = globalThis.playerScaleQa.codeValues; return (window.__combat?.phase === qaValues.player); }, null, { timeout: qaValues.loadTimeoutMs });
        await page.waitForTimeout(fixture.settleMs);
        const initialProfileHash = await page.evaluate(() => window.__combat.gameProfile.hash);
        const unprofiledFixture = unprofiledCase ? await applyUnprofiledFixture(page) : null;
        const reactionFixture = neutralCase || defeatedCase || interruptCase
            ? await applyReactionFixture(page, action) : null;
        const reactionPreview = reactionArtPreview ? await applyReactionArtPreview(page, classId) : null;
        const openingPreview = openingArtPreview ? await applyOpeningArtPreview(page, classId, action) : null;
        const overlay = mode.id === qaValues.overlay ? await applyOverlay(page, classId, action) : null;
        await page.waitForTimeout(fixture.settleMs);
        await installRecorder(page);
        const cdp = await context.newCDPSession(page);
        const frames = [];
        const writes = [];
        cdp.on(qaValues.pageScreencastFrame, event =>
        {
            const file = [qaValues.frame, (String(frames.length).padStart(qaValues.frameNumberDigits, qaValues.frameNumberPadding)), qaValues.jpg].join('');
            frames.push({ file, timestamp: event.metadata.timestamp, metadata: event.metadata });
            writes.push(writeFile(join(dir, file), Buffer.from(event.data, qaValues.base64)));
            cdp.send(qaValues.pageScreencastFrameAck, { sessionId: event.sessionId }).catch(() => {});
        });
        if (!compactCapture) await cdp.send(qaValues.pageStartScreencast, { format: qaValues.jpeg, quality: qaValues.screenshotQuality, everyNthFrame: 1 });
        await page.screenshot({ path: join(dir, qaValues.readyPng) });
        const plays = [...(startAction ? [startAction] : []),
            ...Array.from({ length: repeats }, () => action)];
        const outlineRefresh = [];
        for (let repeat = 0; repeat < plays.length; repeat++)
        {
            const playAction = plays[repeat];
            const instance = await page.evaluate(cardId => { const qaValues = globalThis.playerScaleQa.codeValues; return (window.__combat.piles.hand
                .find(card => card.cardId === cardId).instanceId); }, playAction.card);
            await page.evaluate(() => window.__playerScaleCapture.markers.push({
                name: globalThis.playerScaleQa.markers.cardTap,
                now: performance.now(),
            }));
            await page.locator([qaValues.handCardDataInstanceId, (instance), qaValues.cardSelectorEnd].join('')).click();
            await page.waitForTimeout(qaValues.heldPreviewDelayMs);
            if (outlineRefreshCase)
            {
                await page.evaluate(() => window.__playerScaleCapture.markers.push({
                    name: globalThis.playerScaleQa.markers.refreshBegin,
                    now: performance.now(),
                }));
                outlineRefresh.push(await applyOverlay(page, classId, playAction));
                await page.waitForTimeout(fixture.settleMs);
                await page.screenshot({ path: join(dir, fixture.files.refreshedOutline) });
                await page.evaluate(async () =>
                {
                    const rigs = await import('/src/model/spriteRigOverrides.js');
                    rigs.ResetLiveSpriteRigOverrides();
                    window.__playerScaleCapture.markers.push({
                        name: globalThis.playerScaleQa.markers.refreshReset,
                        now: performance.now(),
                    });
                });
                await page.waitForTimeout(fixture.settleMs);
                await page.screenshot({ path: join(dir, fixture.files.resetOutline) });
            }
            await page.screenshot({ path: join(dir, [qaValues.held, (repeat), qaValues.png].join('')) });
            const alreadyPlayed = await page.evaluate(instance => !window.__combat.piles.hand
                .some(card => card.instanceId === instance), instance);
            await page.evaluate(({ repeat, actionId, alreadyPlayed }) =>
            {
                const qaValues = globalThis.playerScaleQa.codeValues;
                const markers = window.__playerScaleCapture.markers;
                markers.push({ name: qaValues.targetClick, repeat, actionId, alreadyPlayed,
                    now: alreadyPlayed ? markers.at(-1).now : performance.now() });
            }, { repeat, actionId: playAction.id, alreadyPlayed });
            const target = playAction.target === qaValues.enemy ? qaValues.combatantEnemy : qaValues.combatantPlayer;
            if (!alreadyPlayed)
            {
                await page.locator(target).first().click();
            }
            if (skipCase)
            {
                await page.waitForFunction(async () =>
                {
                    const { stageFor } = await import('/src/ui/services/PoseAnimator.js');
                    const sprite = document.querySelector(
                        globalThis.playerScaleQa.codeValues.combatantPlayerSprite);
                    const stage = stageFor(sprite?.querySelector(
                        globalThis.playerScaleQa.selectors.actualStage) || sprite);
                    return stage?.presentation.action && stage.presentation.elapsed > 0
                        && stage.presentation.elapsed < stage.presentation.duration;
                }, null, { timeout: qaValues.loadTimeoutMs });
                await page.evaluate(() => window.__playerScaleCapture.markers.push({
                    name: globalThis.playerScaleQa.markers.skip,
                    now: performance.now(),
                }));
                await page.locator(fixture.selectors.skipSurface).click({
                    position: fixture.skipPoint,
                });
            }
            await page.waitForTimeout(waitMs);
            if (!compactCapture || repeats > 1) await page.screenshot({ path: join(dir, [qaValues.actionReturn, (repeat), qaValues.png].join('')) });
        }
        let endTurnResult = null;
        if (afterTurn || neutralCase || defeatedCase)
        {
            await page.evaluate(() => { const qaValues = globalThis.playerScaleQa.codeValues; return (window.__playerScaleCapture.markers.push({
                name: qaValues.endTurnClick, now: performance.now(),
            })); });
            const before = await page.evaluate(() => window.__combat.eventLog.length);
            await page.locator(qaValues.endTurn2).click();
            const committed = () => page.waitForFunction(({ before, eventType }) =>
                window.__combat.eventLog.slice(before).some(event => event.type === eventType),
            { before, eventType: fixture.events.playerTurnEnd },
            { timeout: fixture.endTurnControl.commitWaitMs }).then(() => true, () => false);
            const pointerCommitted = await committed();
            if (!pointerCommitted)
            {
                await page.evaluate(name => window.__playerScaleCapture.markers.push({ name, now: performance.now() }),
                    fixture.endTurnControl.fallbackMarker);
                await page.keyboard.press(fixture.endTurnControl.key);
            }
            const keyboardCommitted = pointerCommitted ? null : await committed();
            endTurnResult = { pointerCommitted, keyboardCommitted };
            if (!pointerCommitted && !keyboardCommitted)
            {
                throw new Error(fixture.endTurnControl.failedError);
            }
            await page.waitForTimeout(counterVariant?.afterTurnCaptureMs?.[mode.id] || waitMs);
        }
        await page.screenshot({ path: join(dir, qaValues.returnPng) });
        let overlayReset = null;
        if (overlay)
        {
            overlayReset = await page.evaluate(async () =>
            {
        const qaValues = globalThis.playerScaleQa.codeValues;
                const rigs = await import('/src/model/spriteRigOverrides.js');
                rigs.ResetLiveSpriteRigOverrides();
                return rigs.ActiveSpriteRigOverrides();
            });
            await page.waitForTimeout(fixture.settleMs);
            await page.screenshot({ path: join(dir, qaValues.overlayResetPng) });
        }
        if (!compactCapture) await cdp.send(qaValues.pageStopScreencast);
        await Promise.all(writes);
        const data = await page.evaluate(async () =>
        {
        const qaValues = globalThis.playerScaleQa.codeValues;
            const build = await import('/src/buildversion.js');
            const motion = await import('/src/ui/motion.js');
            const performanceFlags = await import('/src/ui/performance.js');
            const rigs = await import('/src/model/spriteRigOverrides.js');
            const capture = window.__playerScaleCapture;
            const canvasRecording = await capture.stop();
            return { canvasRecording, inputEvents: capture.inputEvents, receipts: capture.receipts, images: capture.images, markers: capture.markers,
                initialCombat: capture.initialCombat,
                viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
                browserUserAgent: navigator.userAgent,
                build: { version: build.BUILD_VERSION, source: build.SOURCE,
                    ordinal: build.ORDINAL, edition: build.EDITION, built: build.BUILT },
                effectiveSettings: {
                    reducedMotion: motion.reducedMotionRequested(),
                    liteRendering: performanceFlags.liteRendering(),
                    motionAttackOff: performanceFlags.motionOff(globalThis.playerScaleQa.actionIds.attack),
                    motionHitOff: performanceFlags.motionOff(globalThis.playerScaleQa.actionIds.hit),
                    motionDefeatOff: performanceFlags.motionOff(globalThis.playerScaleQa.actionIds.defeat),
                    rootData: { ...document.documentElement.dataset },
                },
                activeRigOverrides: rigs.ActiveSpriteRigOverrides(),
                timeOrigin: performance.timeOrigin,
                bodyClasses: document.body.className,
                playerClass: window.__combatRunForShot?.class,
                events: window.__combat?.eventLog,
                settings: window.__profile?.()?.settings };
        });
        if (canvasVideo)
        {
            const recording = data.canvasRecording;
            const bytes = Buffer.from(recording.base64, qaValues.base64);
            await writeFile(join(dir, fixture.canvasRecording.videoFile), bytes);
            const savedFrames = [];
            for (const frame of recording.bodyFrames)
            {
                const file = [fixture.canvasRecording.framePrefix,
                    String(savedFrames.length).padStart(qaValues.frameNumberDigits, qaValues.frameNumberPadding),
                    qaValues.png].join('');
                const bytes = Buffer.from(frame.dataUrl.split(fixture.canvasRecording.dataUrlSeparator)[1], qaValues.base64);
                await writeFile(join(dir, file), bytes);
                const { dataUrl, ...metadata } = frame;
                savedFrames.push({ ...metadata, file,
                    sha256: createHash(qaValues.sha256).update(bytes).digest(qaValues.hex) });
            }
            const { base64, bodyFrames, ...metadata } = recording;
            data.canvasRecording = { ...metadata, file: fixture.canvasRecording.videoFile,
                sha256: createHash(qaValues.sha256).update(bytes).digest(qaValues.hex), frames: savedFrames };
        }
        const effectivePacing = await page.evaluate(async () =>
        {
        const qaValues = globalThis.playerScaleQa.codeValues;
            const pace = await import('/src/ui/animationPace.js');
            return { animSpeed: pace.getAnimSpeed(), pacing: pace.actionPacing() };
        });
        const hashes = {};
        for (const src of Object.keys(data.images))
        {
            const response = await page.request.get(src);
            const bytes = await response.body();
            hashes[src] = createHash(qaValues.sha256).update(bytes).digest(qaValues.hex);
        }
        const poses = [...new Set(data.receipts.map(receipt => receipt.pose))];
        const first = data.receipts[0]?.combat;
        const last = data.receipts.at(-1)?.combat;
        const resolved = data.events.some(event => event.type === fixture.events.cardResolved
            && event.cardId === action.card)
            && data.events.some(event => event.type === qaValues.cardPlayed && event.cardId === action.card);
        const sourceEnd = await sourceHashes();
        const sourceStable = JSON.stringify(sourceStart) === JSON.stringify(sourceEnd);
        const buildOrdinalEnd = JSON.parse(await readFile(join(root, fixture.buildOrdinalFile), qaValues.utf8));
        const result = { id, revision, artPin, root, assetRoot, driverSha256, fixtureSha256,
            browserVersion: browser.version(), nodeVersion: process.version,
            capturedAtUtc: new Date().toISOString(), buildOrdinalStart, buildOrdinalEnd,
            sourceStart, sourceEnd, sourceStable, initialProfileHash, cardCatalog,
            selectedAction: action, startingAction: startAction,
            compactCapture, lowOverheadVideo, captureMethod: compactCapture ? fixture.captureMethods.compact : fixture.canvasRecording.note,
            setup, mode, reactionFixture, reactionPreview, openingPreview, unprofiledFixture,
            outlineRefresh, overlay, overlayReset, effectivePacing,
            url, errors, browserWarnings, consoleMessages, endTurnResult, poses, resolved,
            first, last, frameCount: frames.length, ...data, hashes, screencast: frames };
        result.checks = playbackChecks(result, classId, action, mode);
        await writeFile(join(dir, qaValues.receiptsJson), JSON.stringify(result, null, qaValues.jsonIndent));
        if (!compactCapture) await contactSheet(dir, result);
        console.log([(resolved ? qaValues.capturedLabel : qaValues.unresolvedLabel), qaValues.logSeparator, (id), qaValues.poses, (poses.join(qaValues.listSeparator)), qaValues.frames, (frames.length), qaValues.errors, (errors.length)].join(''));
        return { id, resolved, sourceStable, poses, errors, checks: result.checks, dir };
    }
    catch (error)
    {
        await page.screenshot({ path: join(dir, qaValues.failurePng) }).catch(() => {});
        const debug = await page.evaluate(() =>
        {
            const button = document.querySelector(globalThis.playerScaleQa.codeValues.endTurn2);
            return { inputEvents: window.__playerScaleCapture?.inputEvents,
                receipts: window.__playerScaleCapture?.receipts.slice(
                    -globalThis.playerScaleQa.endTurnControl.diagnosticReceiptTail),
                button: button?.outerHTML, activeElement: document.activeElement?.outerHTML,
                events: window.__combat?.eventLog };
        }).catch(() => null);
        const failure = { id, error: String(error), errors, consoleMessages, debug, url };
        await writeFile(join(dir, qaValues.failureJson), JSON.stringify(failure, null, qaValues.jsonIndent));
        console.log([qaValues.failedLabel, (id), qaValues.errorSeparator, (error)].join(''));
        return failure;
    }
    finally
    {
        await context.close();
    }
}

try
{
    if (args.includes(qaValues.renderSheetsFlag))
    {
        for (const entry of await readdir(out, { withFileTypes: true }))
        {
            if (!entry.isDirectory()) continue;
            const dir = join(out, entry.name);
            const capture = JSON.parse(await readFile(join(dir, qaValues.receiptsJson), qaValues.utf8));
            await contactSheet(dir, capture);
        }
    }
    else
    {
        const cases = classes.flatMap(classId => fixture.actions
            .filter(entry => actions.includes(entry.id)).flatMap(action => viewports
                .flatMap(viewport => fixture.modes.filter(entry => modes.includes(entry.id))
                    .map(mode => ({ classId, action, viewport, mode })))));
        let cursor = 0;
        async function runNext()
        {
            while (cursor < cases.length)
            {
                const index = cursor;
                cursor += 1;
                const next = cases[index];
                results[index] = await capture(next.classId, next.action, next.viewport, next.mode);
            }
        }
        await Promise.all(Array.from({ length: Math.min(jobs, cases.length) }, runNext));
        await writeFile(join(out, qaValues.summaryJson), JSON.stringify(
            { revision, artPin, results }, null, qaValues.jsonIndent));
    }
}
finally
{
    await browser.close();
    server.server.close();
}
if (results.some(result => !result.resolved || !result.sourceStable
    || Object.values(result.checks || {}).some(check => check === false || check?.pass === false)))
{
    process.exitCode = 1;
}
