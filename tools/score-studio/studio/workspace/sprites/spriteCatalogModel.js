// Pure, DOM-free Sprite, Animation Set, Trigger & Reference Model catalog builder and filter
// for Score Studio's Sprite Studio. Reads real game sprite/animation manifests and merges overrides.
import classesData from '../../../../../games/ashenspire/content/classes.json' with { type: 'json' };
import equipmentAnimations from '../../../../../content/config/ui/presentation/equipmentAnimations.json' with { type: 'json' };
import { alternativeCardAnimations } from '../../../../../src/content/alternativeCardAnimations.js';
import { alternativeSelectedStances } from '../../../../../src/content/alternativeSelectedStances.js';
import { enemyExpansion } from '../../../../../src/content/enemyExpansion.js';
import { COMBAT_BODY_LANDMARKS } from '../../../../../src/content/combatBodyLandmarks.js';
import { FillTemplate } from '../../../../../src/model/textTemplate.js';
import config from './spriteStudioConfig.json' with { type: 'json' };

const {
    galleryKinds,
    classFilterEnemy,
    triggers,
    limits,
    separators,
    strings,
} = config;

function makeFrame(file, durationMs = limits.defaultFrameMs, isContact = false)
{
    return {
        file: String(file || strings.empty),
        durationMs: Number(durationMs) || limits.defaultFrameMs,
        weight: 1,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        isContact: Boolean(isContact),
    };
}

function classNameOf(classId)
{
    const found = (classesData ?? []).find((row) => row.id === classId);
    return found?.name || classId || strings.empty;
}

function playerActors()
{
    return (classesData ?? []).map((cls) => ({
        id: cls.id,
        label: cls.name || cls.id,
        classId: cls.id,
        isEnemy: false,
        idleFile: alternativeCardAnimations.classes?.[cls.id]?.frames?.ready?.path || strings.empty,
    }));
}

function enemyActors()
{
    return Object.keys(enemyExpansion ?? {}).map((enemyId) => ({
        id: enemyId,
        label: enemyId,
        classId: classFilterEnemy,
        isEnemy: true,
        idleFile: FillTemplate(strings.enemyAssetPattern, {
            id: enemyId,
            pose: Object.keys(enemyExpansion[enemyId]?.poses ?? {}).length
                ? enemyExpansion[enemyId].poses[0]
                : strings.empty,
        }),
    }));
}

/** Lists every playable class and enemy actor with its default idle sprite path. */
export function AllSpriteActors()
{
    return [...playerActors(), ...enemyActors()];
}

/** Resolves the stock animation groups for an actor (4 player classes or 65 enemies). */
export function DefaultActorGroups(actorId)
{
    const groups = {};
    const playerAnim = alternativeCardAnimations.classes?.[actorId];
    if (playerAnim?.sequences)
    {
        for (const [seqKey, seq] of Object.entries(playerAnim.sequences))
        {
            const frames = (seq.poses ?? []).map((pose, idx) =>
            {
                const path = playerAnim.frames?.[pose]?.path || strings.empty;
                const rawDur = Number(seq.durations?.[idx]) || limits.defaultFrameMs;
                const ms = rawDur >= limits.minFrameMs
                    ? Math.round(rawDur)
                    : Math.round(rawDur * limits.defaultFrameMs);
                return makeFrame(path, ms, idx === seq.impact);
            }).filter((frame) => Boolean(frame.file));
            if (frames.length)
            {
                groups[seqKey] = {
                    label: seq.label || seqKey,
                    classId: actorId,
                    poseType: config.defaults.poseType,
                    poseScale: config.defaults.poseScale,
                    lockIdlePixelScale: config.defaults.lockIdlePixelScale,
                    referenceModel: [strings.playerModelPrefix, actorId].join(strings.empty),
                    triggers: triggers.includes(seqKey)
                        ? [seqKey]
                        : [],
                    frames,
                };
            }
        }
        return groups;
    }
    const enemyAnim = enemyExpansion?.[actorId];
    if (enemyAnim?.actions)
    {
        for (const [actionKey, steps] of Object.entries(enemyAnim.actions))
        {
            const frames = (steps ?? []).map((step, idx) =>
            {
                const file = FillTemplate(strings.enemyAssetPattern, {
                    id: actorId,
                    pose: step.pose,
                });
                const ms = Number(step.duration) || limits.defaultFrameMs;
                const mid = Math.floor((steps.length - 1) / config.stage.half);
                return makeFrame(file, ms, idx === mid);
            }).filter((frame) => Boolean(frame.file));
            if (frames.length)
            {
                groups[actionKey] = {
                    label: actionKey,
                    classId: classFilterEnemy,
                    poseType: config.defaults.poseType,
                    poseScale: config.defaults.poseScale,
                    lockIdlePixelScale: config.defaults.lockIdlePixelScale,
                    referenceModel: [strings.enemyModelPrefix, actorId].join(strings.empty),
                    triggers: triggers.includes(actionKey)
                        ? [actionKey]
                        : [],
                    frames,
                };
            }
        }
    }
    return groups;
}

function collectPlayerEntries(sprites, sets, models, seenSprites)
{
    for (const [classId, classAnim] of Object.entries(alternativeCardAnimations.classes ?? {}))
    {
        const modelId = [strings.playerModelPrefix, classId].join(strings.empty);
        const classLabel = classNameOf(classId);
        const frameEntries = Object.entries(classAnim.frames ?? {});
        models.push({
            kind: galleryKinds.models,
            id: modelId,
            label: [classLabel, classAnim.referenceWeapon || classId].join(separators.space),
            classId,
            actorId: classId,
            file: classAnim.frames?.ready?.path || strings.empty,
            count: frameEntries.length,
        });
        for (const [poseKey, frame] of frameEntries)
        {
            if (!frame?.path || seenSprites.has(frame.path))
            {
                continue;
            }
            seenSprites.add(frame.path);
            sprites.push({
                kind: galleryKinds.sprites,
                id: [classId, poseKey].join(separators.colon),
                label: [classLabel, poseKey].join(separators.space),
                classId,
                actorId: classId,
                modelId,
                file: frame.path,
                landmarks: COMBAT_BODY_LANDMARKS[frame.path] ?? null,
            });
        }
        for (const [seqKey, seq] of Object.entries(classAnim.sequences ?? {}))
        {
            const firstPose = seq.poses?.[0];
            sets.push({
                kind: galleryKinds.sets,
                id: [classId, seqKey].join(separators.colon),
                label: [classLabel, seq.label || seqKey].join(separators.space),
                classId,
                actorId: classId,
                groupId: seqKey,
                modelId,
                file: classAnim.frames?.[firstPose]?.path || strings.empty,
                count: (seq.poses ?? []).length,
            });
        }
    }
}

function collectPilotAndEquipmentModels(sprites, models, seenSprites)
{
    const pilot = alternativeSelectedStances.weaponProfiles?.[strings.pilotModelId];
    if (pilot?.frames)
    {
        const entries = Object.entries(pilot.frames);
        models.push({
            kind: galleryKinds.models,
            id: strings.pilotModelId,
            label: strings.pilotModelId,
            classId: pilot.classId,
            actorId: pilot.classId,
            file: entries[0]?.[1]?.path || strings.empty,
            count: entries.length,
        });
        for (const [poseKey, frame] of entries)
        {
            if (!frame?.path || seenSprites.has(frame.path))
            {
                continue;
            }
            seenSprites.add(frame.path);
            sprites.push({
                kind: galleryKinds.sprites,
                id: [strings.pilotModelId, poseKey].join(separators.colon),
                label: [pilot.classId, poseKey].join(separators.space),
                classId: pilot.classId,
                actorId: pilot.classId,
                modelId: strings.pilotModelId,
                file: frame.path,
                landmarks: COMBAT_BODY_LANDMARKS[frame.path] ?? null,
            });
        }
    }
    for (const [profileId, profile] of Object.entries(equipmentAnimations.motionProfiles ?? {}))
    {
        models.push({
            kind: galleryKinds.models,
            id: [strings.equipmentModelPrefix, profileId].join(strings.empty),
            label: profileId,
            classId: strings.empty,
            actorId: strings.defaultActorId,
            file: strings.empty,
            count: Object.keys(profile?.clips ?? {}).length,
        });
    }
}

function collectEnemyEntries(sprites, sets, models, seenSprites)
{
    for (const [enemyId, art] of Object.entries(enemyExpansion ?? {}))
    {
        const modelId = [strings.enemyModelPrefix, enemyId].join(strings.empty);
        const idlePose = art.poses?.[0] || strings.empty;
        const idleFile = idlePose
            ? FillTemplate(strings.enemyAssetPattern, {
                id: enemyId,
                pose: idlePose,
            })
            : strings.empty;
        models.push({
            kind: galleryKinds.models,
            id: modelId,
            label: enemyId,
            classId: classFilterEnemy,
            actorId: enemyId,
            file: idleFile,
            count: (art.poses ?? []).length,
        });
        if (idleFile && !seenSprites.has(idleFile))
        {
            seenSprites.add(idleFile);
            sprites.push({
                kind: galleryKinds.sprites,
                id: [enemyId, idlePose].join(separators.colon),
                label: [enemyId, idlePose].join(separators.space),
                classId: classFilterEnemy,
                actorId: enemyId,
                modelId,
                file: idleFile,
                landmarks: COMBAT_BODY_LANDMARKS[idleFile] ?? null,
            });
        }
        for (const [actionKey, steps] of Object.entries(art.actions ?? {}))
        {
            const firstPose = steps?.[0]?.pose;
            const file = firstPose
                ? FillTemplate(strings.enemyAssetPattern, {
                    id: enemyId,
                    pose: firstPose,
                })
                : idleFile;
            sets.push({
                kind: galleryKinds.sets,
                id: [enemyId, actionKey].join(separators.colon),
                label: [enemyId, actionKey].join(separators.space),
                classId: classFilterEnemy,
                actorId: enemyId,
                groupId: actionKey,
                modelId,
                file,
                count: (steps ?? []).length,
            });
        }
    }
}

function collectTriggerEntries(sets)
{
    return triggers.map((triggerKey) =>
    {
        const matching = sets.filter((item) => item.groupId === triggerKey);
        return {
            kind: galleryKinds.triggers,
            id: triggerKey,
            label: triggerKey,
            classId: strings.empty,
            actorId: matching[0]?.actorId || strings.defaultActorId,
            groupId: triggerKey,
            file: matching[0]?.file || strings.empty,
            count: matching.length,
        };
    });
}

/** Builds the complete Sprite, Animation Set, Trigger & Reference Model catalog. */
export function BuildSpriteCatalog()
{
    const sprites = [];
    const sets = [];
    const models = [];
    const seenSprites = new Set();
    collectPlayerEntries(sprites, sets, models, seenSprites);
    collectPilotAndEquipmentModels(sprites, models, seenSprites);
    collectEnemyEntries(sprites, sets, models, seenSprites);
    const triggerItems = collectTriggerEntries(sets);
    return {
        sprites,
        sets,
        triggers: triggerItems,
        models,
        all: [...sprites, ...sets, ...triggerItems, ...models],
    };
}

/** Filters the sprite catalog by view mode, class filter, and search query. */
export function FilterSpriteCatalog(catalog, {
    mode = galleryKinds.all,
    classId = strings.empty,
    query = strings.empty,
} = {})
{
    const pool = catalog?.[mode] ?? catalog?.all ?? [];
    const needle = String(query || strings.empty).trim().toLowerCase();
    return pool.filter((item) =>
    {
        if (classId && item.classId && item.classId !== classId)
        {
            return false;
        }
        if (!needle)
        {
            return true;
        }
        const hay = [item.label, item.id, item.classId, item.modelId, item.file]
            .filter(Boolean)
            .join(separators.space)
            .toLowerCase();
        return hay.includes(needle);
    }).slice(0, limits.maxGalleryItems);
}

function sanitizeRigEntry(rig)
{
    const cleanGroups = {};
    for (const [groupId, group] of Object.entries(rig.groups ?? {}))
    {
        if (!group || typeof group !== typeof config)
        {
            continue;
        }
        cleanGroups[groupId] = {
            ...group,
            poseType: group.poseType || config.defaults.poseType,
            poseScale: Number(group.poseScale) || config.defaults.poseScale,
            lockIdlePixelScale: Boolean(group.lockIdlePixelScale ?? config.defaults.lockIdlePixelScale),
        };
    }
    return {
        combatScale: Number(rig.combatScale) || config.defaults.combatScale,
        anchorX: Math.round(Number(rig.anchorX) || config.defaults.anchorX),
        anchorY: Math.round(Number(rig.anchorY) || config.defaults.anchorY),
        lockIdlePixelScale: Boolean(rig.lockIdlePixelScale ?? config.defaults.lockIdlePixelScale),
        usePaintedEquipment: Boolean(rig.usePaintedEquipment ?? config.defaults.usePaintedEquipment),
        groups: cleanGroups,
    };
}

/** Serializes the active override map cleanly for games/ashenspire/content/spriteRigOverrides.json. */
export function SerializeSpriteRigTable(actorsMap, classesMap = {})
{
    const cleanClasses = {};
    for (const [classId, rig] of Object.entries(classesMap ?? {}))
    {
        if (rig && typeof rig === typeof config)
        {
            cleanClasses[classId] = sanitizeRigEntry(rig);
        }
    }
    const cleanActors = {};
    for (const [actorId, rig] of Object.entries(actorsMap ?? {}))
    {
        if (rig && typeof rig === typeof config)
        {
            cleanActors[actorId] = sanitizeRigEntry(rig);
        }
    }
    return {
        version: config.rigVersion,
        classes: cleanClasses,
        actors: cleanActors,
    };
}
