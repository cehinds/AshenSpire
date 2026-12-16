import { OriginalAlternativeCardAnimationFamily } from '../../model/cardAnimationFamily.js';
import { COMBAT_BODY_LANDMARKS } from '../../content/combatBodyLandmarks.js';
import { playerPlacementRules } from '../../content/generated/playerPlacementRules.js';
import { playerFrameCalibration } from '../../content/generated/playerFrameCalibration.js';
import { ResolvePlayerFrameCalibration } from '../../model/PlayerFrameCalibration.js';
import { PlayerFramesForClass } from './PlayerFrameCatalog.js';
import { OriginalPlayerDefeatedFrame } from './OriginalPlayerDefeatedFrame.js';

export { OriginalPlayerDefeatedFrame };

/**
 * Captures raw class/profile metadata without rewriting the global explicit-file catalog.
 * @param {object} options Class and selected weapon/smash profile identities.
 * @returns {object|null} Complete original path inventory and fixed raw Ready reference.
 */
export function CreateOriginalPlayerSourceContext({
    classId,
    weaponProfile = null,
    smashProfile = null,
    rules = playerPlacementRules,
    calibration = playerFrameCalibration,
})
{
    const assembly = OriginalAlternativeCardAnimationFamily(classId, {
        weaponProfile,
        smashProfile,
        placementRules: rules,
    });
    if (!assembly)
    {
        return null;
    }
    const defeatedFrame = OriginalPlayerDefeatedFrame(classId);
    const frame = assembly.frames[playerPlacementRules.preview.readyPose];
    return structuredClone({
        classId,
        weaponProfile,
        smashProfile,
        assembly,
        defeatedFrame,
        sourceContext: {
            originalPaths: [...new Set([
                ...Object.values(PlayerFramesForClass(classId)).map(entry => entry.path),
                defeatedFrame?.path,
            ].filter(Boolean))],
        },
        rules,
        calibration,
        rawReady: {
            frame,
            calibration: ResolvePlayerFrameCalibration(calibration, frame.path),
            landmarks: COMBAT_BODY_LANDMARKS[frame.path],
        },
    });
}
