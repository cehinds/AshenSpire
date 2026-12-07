// Runtime registry for combat sprite rig overrides: class-level inheritance (classes -> actors ->
// groups -> frames), Idle-reference pixel-scale lock, poseScale presets (preventing squat/crouch
// ballooning), weighted frame durations, pre-save validation, and instant live Playtest hot-patch.
// All defaults, bounds, presets, keys, and validation thresholds come from spriteRigRules.json.
import { spriteRigOverrides as stockOverrides } from '../content/generated/spriteRigOverrides.js';
import { spriteRigRules as rules } from '../content/generated/spriteRigRules.js';

export const LIVE_SPRITE_RIG_STORAGE_KEY = rules.storageKey;
export const SPRITE_VISUAL_REFRESH_EVENT = rules.visualRefreshEvent;
export const SPRITE_POSE_PRESETS = rules.posePresets;

const {
    defaults,
    bounds,
    validation,
    types,
    strings,
} = rules;

const ZERO = defaults.anchorX;
const ONE = defaults.combatScale;

let liveOverlay = null;
let revision = ZERO;

function dispatchVisualRefresh()
{
    try
    {
        if (typeof globalThis.window?.dispatchEvent === 'function' && typeof globalThis.CustomEvent === 'function')
        {
            globalThis.window.dispatchEvent(new globalThis.CustomEvent(SPRITE_VISUAL_REFRESH_EVENT));
        }
    }
    catch
    {
        // Ignore in headless/non-DOM Node test environments.
    }
}

function readSessionOverlay()
{
    try
    {
        if (typeof window === types.undefined || !window.sessionStorage)
        {
            return null;
        }
        const search = String(window.location?.search || strings.empty);
        if (!search.includes(rules.debugQueryFlag))
        {
            return null;
        }
        const raw = window.sessionStorage.getItem(LIVE_SPRITE_RIG_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    }
    catch
    {
        return null;
    }
}

function clampNumber(value, min, max, fallback)
{
    const n = Number(value);
    if (!Number.isFinite(n))
    {
        return fallback;
    }
    return Math.min(max, Math.max(min, n));
}

function clampCombatScale(value)
{
    const n = Number(value);
    if (!Number.isFinite(n) || n <= ZERO)
    {
        return defaults.combatScale;
    }
    return Math.min(bounds.maxCombatScale, Math.max(bounds.minCombatScale, n));
}

function clampPoseScale(value)
{
    const n = Number(value);
    if (!Number.isFinite(n) || n <= ZERO)
    {
        return defaults.poseScale;
    }
    return Math.min(bounds.maxPoseScale, Math.max(bounds.minPoseScale, n));
}

function clampFrameMs(value, fallback = defaults.durationMs)
{
    const n = Number(value);
    if (!Number.isFinite(n) || n <= ZERO)
    {
        return fallback;
    }
    return Math.min(bounds.maxFrameMs, Math.max(bounds.minFrameMs, Math.round(n)));
}

function clampAnchor(value)
{
    return Math.round(clampNumber(value, bounds.minAnchor, bounds.maxAnchor, defaults.anchorX));
}

function activeSource()
{
    if (liveOverlay && typeof liveOverlay === types.object)
    {
        return liveOverlay;
    }
    const session = readSessionOverlay();
    if (session && typeof session === types.object)
    {
        liveOverlay = session;
        return liveOverlay;
    }
    return stockOverrides;
}

function normalizeFrame(frame)
{
    return {
        file: String(frame?.file || strings.empty),
        durationMs: clampFrameMs(frame?.durationMs, defaults.durationMs),
        weight: clampNumber(frame?.weight, bounds.minPoseScale, bounds.maxCombatScale, defaults.weight),
        scale: clampPoseScale(frame?.scale),
        offsetX: clampAnchor(frame?.offsetX),
        offsetY: clampAnchor(frame?.offsetY),
        isContact: Boolean(frame?.isContact ?? defaults.isContact),
    };
}

function normalizeGroup(groupId, group, sourceKind)
{
    const preset = rules.posePresets.find((entry) => entry.id === group?.poseType);
    const poseScale = group?.poseScale !== undefined
        ? clampPoseScale(group.poseScale)
        : (preset ? preset.poseScale : defaults.poseScale);
    const lockIdlePixelScale = group?.lockIdlePixelScale !== undefined
        ? Boolean(group.lockIdlePixelScale)
        : (preset ? Boolean(preset.lockIdlePixelScale) : defaults.lockIdlePixelScale);
    return {
        groupId,
        label: group?.label || groupId,
        poseType: group?.poseType || defaults.poseType,
        poseScale,
        lockIdlePixelScale,
        inherited: sourceKind === strings.classSource,
        triggers: Array.isArray(group?.triggers) ? group.triggers.filter(Boolean) : [],
        frames: Array.isArray(group?.frames)
            ? group.frames.map(normalizeFrame).filter((frame) => Boolean(frame.file))
            : [],
    };
}

/** Monotonic counter bumped on every live Studio rig hot-patch so stages invalidate paint caches. */
export function SpriteRigRevision()
{
    return revision;
}

/** Installs an in-memory live Studio rig override table (from postMessage or tests). */
export function SetLiveSpriteRigOverrides(nextOverrides)
{
    liveOverlay = nextOverrides && typeof nextOverrides === types.object
        ? structuredClone(nextOverrides)
        : null;
    revision += ONE;
    dispatchVisualRefresh();
}

/** Clears any live in-memory Studio rig override, falling back to committed JSON. */
export function ResetLiveSpriteRigOverrides()
{
    liveOverlay = null;
    revision += ONE;
    dispatchVisualRefresh();
}

/** Returns the active full spriteRigOverrides table (live overlay if present, else stock JSON). */
export function ActiveSpriteRigOverrides()
{
    return activeSource();
}

/** Returns normalized class-level default sprite rig overrides for `classId`, or null. */
export function GetClassSpriteRig(classId)
{
    if (!classId)
    {
        return null;
    }
    const raw = activeSource()?.classes?.[classId];
    if (!raw || typeof raw !== types.object)
    {
        return null;
    }
    return {
        combatScale: clampCombatScale(raw.combatScale),
        anchorX: clampAnchor(raw.anchorX),
        anchorY: clampAnchor(raw.anchorY),
        lockIdlePixelScale: Boolean(raw.lockIdlePixelScale ?? defaults.lockIdlePixelScale),
        usePaintedEquipment: Boolean(raw.usePaintedEquipment ?? defaults.usePaintedEquipment),
        groups: raw.groups && typeof raw.groups === types.object ? raw.groups : {},
    };
}

/**
 * Returns normalized combat rig overrides for an actor id (classId or enemyId), cleanly inheriting
 * class-level defaults when `classId` (or `raw.classId`) is defined. Returns null if neither exists.
 */
export function GetActorSpriteRig(actorId, classId = strings.empty)
{
    if (!actorId && !classId)
    {
        return null;
    }
    const source = activeSource();
    const rawActor = actorId ? source?.actors?.[actorId] : null;
    const effectiveClassId = classId || rawActor?.classId || strings.empty;
    const classRig = effectiveClassId && effectiveClassId !== actorId
        ? GetClassSpriteRig(effectiveClassId)
        : GetClassSpriteRig(actorId);
    const hasActor = Boolean(rawActor && typeof rawActor === types.object);
    if (!hasActor && !classRig)
    {
        return null;
    }
    const mergedGroups = {
        ...(classRig?.groups ?? {}),
        ...(hasActor && rawActor.groups && typeof rawActor.groups === types.object ? rawActor.groups : {}),
    };
    return {
        classId: effectiveClassId || actorId || strings.empty,
        inheritedFromClass: Boolean(classRig),
        hasActorOverride: hasActor,
        combatScale: hasActor && rawActor.combatScale !== undefined
            ? clampCombatScale(rawActor.combatScale)
            : (classRig?.combatScale ?? defaults.combatScale),
        anchorX: hasActor && rawActor.anchorX !== undefined
            ? clampAnchor(rawActor.anchorX)
            : (classRig?.anchorX ?? defaults.anchorX),
        anchorY: hasActor && rawActor.anchorY !== undefined
            ? clampAnchor(rawActor.anchorY)
            : (classRig?.anchorY ?? defaults.anchorY),
        lockIdlePixelScale: hasActor && rawActor.lockIdlePixelScale !== undefined
            ? Boolean(rawActor.lockIdlePixelScale)
            : (classRig?.lockIdlePixelScale ?? defaults.lockIdlePixelScale),
        usePaintedEquipment: hasActor && rawActor.usePaintedEquipment !== undefined
            ? Boolean(rawActor.usePaintedEquipment)
            : (classRig?.usePaintedEquipment ?? defaults.usePaintedEquipment),
        groups: mergedGroups,
        classGroupKeys: Object.keys(classRig?.groups ?? {}),
        actorGroupKeys: Object.keys(hasActor && rawActor.groups ? rawActor.groups : {}),
    };
}

/** Finds a custom animation group assigned to `triggerKey` for `actorId`, or null. */
export function GetActorTriggerOverride(actorId, triggerKey, classId = strings.empty)
{
    const rig = GetActorSpriteRig(actorId, classId);
    if (!rig || !triggerKey)
    {
        return null;
    }
    const actorKeys = new Set(rig.actorGroupKeys ?? []);
    for (const [groupId, group] of Object.entries(rig.groups))
    {
        if (!group || !Array.isArray(group.triggers) || !Array.isArray(group.frames) || !group.frames.length)
        {
            continue;
        }
        if (group.triggers.includes(triggerKey))
        {
            const sourceKind = actorKeys.has(groupId)
                ? strings.actorSource
                : strings.classSource;
            const normalized = normalizeGroup(groupId, group, sourceKind);
            if (normalized.frames.length)
            {
                return normalized;
            }
        }
    }
    return null;
}

/** Resolves effective pose scale & pixel-lock for a frame without ballooning crouched poses. */
export function ResolveEffectivePoseScale(actorRig, group, frame)
{
    const combatScale = clampCombatScale(actorRig?.combatScale);
    const groupPoseScale = group?.poseScale !== undefined
        ? clampPoseScale(group.poseScale)
        : defaults.poseScale;
    const frameScale = frame?.scale !== undefined
        ? clampPoseScale(frame.scale)
        : defaults.frameScale;
    const lockIdlePixelScale = Boolean(
        group?.lockIdlePixelScale ?? actorRig?.lockIdlePixelScale ?? defaults.lockIdlePixelScale,
    );
    return {
        combatScale,
        poseScale: groupPoseScale * frameScale,
        lockIdlePixelScale,
        totalScale: combatScale * groupPoseScale * frameScale,
    };
}

/** Validates a spriteRigOverrides table before saving, returning structured warning records. */
export function ValidateSpriteRigTable(table)
{
    const issues = [];
    const checkRig = (scope, id, rig) =>
    {
        if (!rig || typeof rig !== types.object)
        {
            return;
        }
        const scale = Number(rig.combatScale ?? defaults.combatScale);
        if (scale < validation.extremeScaleLow || scale > validation.extremeScaleHigh)
        {
            issues.push({
                kind: validation.issueKinds.extremeScale,
                scope,
                id,
                value: scale,
            });
        }
        const ax = Math.abs(Number(rig.anchorX ?? defaults.anchorX));
        const ay = Math.abs(Number(rig.anchorY ?? defaults.anchorY));
        if (ax > validation.maxAnchorWarn || ay > validation.maxAnchorWarn)
        {
            issues.push({
                kind: validation.issueKinds.extremeAnchor,
                scope,
                id,
                value: Math.max(ax, ay),
            });
        }
        for (const [groupId, group] of Object.entries(rig.groups ?? {}))
        {
            const frames = Array.isArray(group?.frames) ? group.frames : [];
            if (frames.length < validation.minFramesPerGroup)
            {
                issues.push({
                    kind: validation.issueKinds.emptyGroup,
                    scope,
                    id,
                    groupId,
                });
            }
            for (const frame of frames)
            {
                if (!String(frame?.file || strings.empty).trim())
                {
                    issues.push({
                        kind: validation.issueKinds.missingFile,
                        scope,
                        id,
                        groupId,
                    });
                }
            }
        }
    };
    for (const [classId, rig] of Object.entries(table?.classes ?? {}))
    {
        checkRig(strings.classSource, classId, rig);
    }
    for (const [actorId, rig] of Object.entries(table?.actors ?? {}))
    {
        checkRig(strings.actorSource, actorId, rig);
    }
    return issues;
}

/** Computes weighted per-frame durations (in ms) honoring authored frame weights/durations. */
export function ComputeWeightedFrameDurations(frames, totalTargetMs, minFrameMs = defaults.minFrameMs)
{
    if (!Array.isArray(frames) || !frames.length)
    {
        return [];
    }
    const weights = frames.map((frame) =>
    {
        const explicit = Number(frame?.durationMs ?? frame?.duration ?? frame?.weight);
        return Number.isFinite(explicit) && explicit > ZERO ? explicit : defaults.weight;
    });
    const hasExplicitMs = frames.some((frame) => Number(frame?.durationMs) >= bounds.minFrameMs);
    if (hasExplicitMs)
    {
        return frames.map((frame) => clampFrameMs(frame?.durationMs, Math.max(minFrameMs, defaults.durationMs)));
    }
    const weightSum = weights.reduce((acc, value) => acc + value, ZERO) || frames.length;
    const minTotal = Math.max(Number(totalTargetMs) || ZERO, minFrameMs * frames.length);
    return weights.map((weight) => Math.max(minFrameMs, Math.round((weight / weightSum) * minTotal)));
}
