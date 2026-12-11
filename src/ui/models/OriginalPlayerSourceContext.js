import { OriginalAlternativeCardAnimationFamily } from '../../model/cardAnimationFamily.js';
import { DEFEATED_ART } from '../../content/defeatedArt.js';
import { COMBAT_BODY_LANDMARKS } from '../../content/combatBodyLandmarks.js';
import { playerPlacementRules } from '../../content/generated/playerPlacementRules.js';
import { playerFrameCalibration } from '../../content/generated/playerFrameCalibration.js';
import { ResolvePlayerFrameCalibration } from '../../model/PlayerFrameCalibration.js';
import { PlayerFramesForClass } from './PlayerFrameCatalog.js';

/**
 * Preserves the legacy defeated source's own registration only for original fallback pixels.
 * @param {string} classId Player class identity.
 * @returns {object|null} Original defeated descriptor, or null without authored art.
 */
export function OriginalPlayerDefeatedFrame(classId)
{
    const definition = DEFEATED_ART[classId];
    if (!definition?.file)
    {
        return null;
    }
    const rules = playerPlacementRules;
    const { xIndex, yIndex, identityScale } = rules.preview;
    const scale = Number(definition.scale) || identityScale;
    return {
        path: definition.file,
        size: [...rules.logicalSize],
        placementScale: scale,
        drawOffset: [
            rules.stageRoot[xIndex] - rules.logicalSize[xIndex] * rules.centerFraction * scale,
            rules.stageRoot[yIndex] - rules.stageRoot[yIndex] * scale,
        ],
    };
}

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
