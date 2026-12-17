import { alternativeSelectedStances } from '../../content/alternativeSelectedStances.js';
import { playerFrameCalibration as calibrationTable } from '../../content/generated/playerFrameCalibration.js';
import { playerPlacementRules as rules } from '../../content/generated/playerPlacementRules.js';
import { OriginalAlternativeCardAnimationFamily } from '../../model/cardAnimationFamily.js';
import { OriginalPlayerDefeatedFrame } from './OriginalPlayerDefeatedFrame.js';

const catalog = new Map();
let knownFrames = null;

/**
 * Resolves file geometry globally so dropping another class's art cannot change its logical size.
 * @returns {object} Canonical frames indexed by their asset paths.
 */
export function KnownPlayerFrames()
{
    if (!knownFrames)
    {
        knownFrames = {};
        for (const classId of Object.keys(alternativeSelectedStances.classes))
        {
            for (const frame of Object.values(PlayerFramesForClass(classId) || {}))
            {
                knownFrames[frame.path] = frame;
            }
        }
    }
    return knownFrames;
}

/**
 * Returns every authored player frame for a class, independent of the active equipment profile.
 * @param {string} classId Class identity.
 * @returns {object|null} Canonical authored frames, or null for unsupported actors.
 */
export function PlayerFramesForClass(classId)
{
    if (catalog.has(classId))
    {
        return catalog.get(classId);
    }
    const base = OriginalAlternativeCardAnimationFamily(classId, { smashProfile: classId, placementRules: rules });
    if (!base)
    {
        return null;
    }
    const frames = Object.fromEntries(
        Object.values(base.frames)
            .map(frame => [frame.path, frame]),
    );
    frames[rules.preview.readyPose] = base.frames[rules.preview.readyPose];
    const defeated = OriginalPlayerDefeatedFrame(classId);
    if (defeated)
    {
        frames[defeated.path] = defeated;
    }
    for (
        const [weaponProfile, profile] of Object.entries(alternativeSelectedStances.weaponProfiles)
    )
    {
        if (profile.classId === classId)
        {
            const profileFrames = OriginalAlternativeCardAnimationFamily(classId, { weaponProfile, placementRules: rules })
                .frames;
            for (const frame of Object.values(profileFrames))
            {
                frames[frame.path] = frame;
            }
        }
    }
    catalog.set(classId, frames);
    return frames;
}

/**
 * Maps a known alternate raster back to its logical frame and calibration identity.
 * @param {string} path Full or mobile asset path.
 * @param {object} frames Canonical class frame catalog.
 * @returns {string} Canonical asset identity, unchanged for unknown files.
 */
export function CanonicalPlayerFramePath(path, frames)
{
    const known = Object.values(frames).find(frame => frame.lite === path);
    if (known)
    {
        return known.path;
    }
    const authored = Object.entries(calibrationTable.frames)
        .find(([, entry]) => entry.authoredFrame?.lite === path);
    return authored?.[rules.preview.xIndex] || path;
}
