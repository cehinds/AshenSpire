// Runtime registry for combat sprite rig overrides (combatScale, foot anchor offsets,
// custom animation groups/triggers/frame timings, and Studio live hot-patch overlays).
import { spriteRigOverrides as stockOverrides } from '../content/generated/spriteRigOverrides.js';

export const LIVE_SPRITE_RIG_STORAGE_KEY = 'studioLiveSpriteRigs';
const MIN_COMBAT_SCALE = 0.4;
const MAX_COMBAT_SCALE = 2.5;
const MIN_FRAME_MS = 30;
const MAX_FRAME_MS = 2000;

let liveOverlay = null;
let revision = 0;

function readSessionOverlay()
{
    try
    {
        if (typeof window === 'undefined' || !window.sessionStorage)
        {
            return null;
        }
        const search = String(window.location?.search || '');
        if (!search.includes('studioDebug=1'))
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

function clampScale(value)
{
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0)
    {
        return 1;
    }
    return Math.min(MAX_COMBAT_SCALE, Math.max(MIN_COMBAT_SCALE, n));
}

function clampFrameMs(value, fallback = 120)
{
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0)
    {
        return fallback;
    }
    return Math.min(MAX_FRAME_MS, Math.max(MIN_FRAME_MS, Math.round(n)));
}

function activeSource()
{
    if (liveOverlay && typeof liveOverlay === 'object')
    {
        return liveOverlay;
    }
    const session = readSessionOverlay();
    if (session && typeof session === 'object')
    {
        liveOverlay = session;
        return liveOverlay;
    }
    return stockOverrides;
}

/** Monotonic counter bumped on every live Studio rig hot-patch so stages invalidate paint caches. */
export function SpriteRigRevision()
{
    return revision;
}

/** Installs an in-memory live Studio rig override table (from postMessage or tests). */
export function SetLiveSpriteRigOverrides(nextOverrides)
{
    liveOverlay = nextOverrides && typeof nextOverrides === 'object'
        ? structuredClone(nextOverrides)
        : null;
    revision += 1;
}

/** Clears any live in-memory Studio rig override, falling back to committed JSON. */
export function ResetLiveSpriteRigOverrides()
{
    liveOverlay = null;
    revision += 1;
}

/** Returns the active full spriteRigOverrides table (live overlay if present, else stock JSON). */
export function ActiveSpriteRigOverrides()
{
    return activeSource();
}

/** Returns normalized combat rig overrides for an actor id (classId or enemyId), or null. */
export function GetActorSpriteRig(actorId)
{
    if (!actorId)
    {
        return null;
    }
    const raw = activeSource()?.actors?.[actorId];
    if (!raw || typeof raw !== 'object')
    {
        return null;
    }
    return {
        combatScale: clampScale(raw.combatScale),
        anchorX: Number(raw.anchorX) || 0,
        anchorY: Number(raw.anchorY) || 0,
        usePaintedEquipment: Boolean(raw.usePaintedEquipment),
        groups: raw.groups && typeof raw.groups === 'object' ? raw.groups : {},
    };
}

/** Finds a custom animation group assigned to `triggerKey` for `actorId`, or null. */
export function GetActorTriggerOverride(actorId, triggerKey)
{
    const rig = GetActorSpriteRig(actorId);
    if (!rig || !triggerKey)
    {
        return null;
    }
    for (const [groupId, group] of Object.entries(rig.groups))
    {
        if (!group || !Array.isArray(group.triggers) || !Array.isArray(group.frames) || !group.frames.length)
        {
            continue;
        }
        if (group.triggers.includes(triggerKey))
        {
            return {
                groupId,
                label: group.label || groupId,
                frames: group.frames.map((frame) => ({
                    file: String(frame?.file || ''),
                    durationMs: clampFrameMs(frame?.durationMs, 120),
                    weight: Number(frame?.weight) || 1,
                    scale: clampScale(frame?.scale),
                    offsetX: Number(frame?.offsetX) || 0,
                    offsetY: Number(frame?.offsetY) || 0,
                    isContact: Boolean(frame?.isContact),
                })).filter((frame) => Boolean(frame.file)),
            };
        }
    }
    return null;
}

/** Computes weighted per-frame durations (in ms) honoring authored frame weights/durations. */
export function ComputeWeightedFrameDurations(frames, totalTargetMs, minFrameMs = 60)
{
    if (!Array.isArray(frames) || !frames.length)
    {
        return [];
    }
    const weights = frames.map((frame) =>
    {
        const explicit = Number(frame?.durationMs ?? frame?.duration ?? frame?.weight);
        return Number.isFinite(explicit) && explicit > 0 ? explicit : 1;
    });
    const hasExplicitMs = frames.some((frame) => Number(frame?.durationMs) >= MIN_FRAME_MS);
    if (hasExplicitMs)
    {
        return frames.map((frame) => clampFrameMs(frame?.durationMs, Math.max(minFrameMs, 120)));
    }
    const weightSum = weights.reduce((acc, value) => acc + value, 0) || frames.length;
    const minTotal = Math.max(Number(totalTargetMs) || 0, minFrameMs * frames.length);
    return weights.map((weight) => Math.max(minFrameMs, Math.round((weight / weightSum) * minTotal)));
}
