import { DEFEATED_ART } from '../../content/defeatedArt.js';
import { playerPlacementRules } from '../../content/generated/playerPlacementRules.js';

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
