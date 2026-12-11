import config from './playerSourcePreviewConfig.json' with { type: 'json' };
import { playerPlacementRules as rules } from '../../content/generated/playerPlacementRules.js';

/**
 * Resolves stock origin/Ready bookends against the explicitly captured held presentation.
 * @param {string} pose Authored sequence pose.
 * @param {object} options Captured stance and resolved origin pose.
 * @returns {object} Selected pose and whether held-group overrides apply to this bookend.
 */
export function ResolvePlayerBookendPose(pose, {
    stance = null,
    originPose = rules.preview.readyPose,
} = {})
{
    const heldBookend = pose === config.originPose
        || (pose === rules.preview.readyPose && Boolean(stance));
    let selected = pose === config.originPose ? originPose : pose;
    if (selected === rules.preview.readyPose && stance)
    {
        selected = config.heldPrefix + stance;
    }
    return { pose: selected, heldBookend };
}
