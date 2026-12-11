// The fight the single fight start mode opens: the player character and the enemy character the
// game file configures, in the shape a fight setup record reads.
import {
    FeatureSwitches,
    StartModeId,
    StartModes,
} from './featureState.js';

/**
 * The configured single fight, or null when the game file does not start in one.
 * @param {object} game The game file.
 * @returns {{ scene: string, settings: Object<string, string> }|null} The mode's scene and its
 * chosen values by setting id (character, enemy).
 */
export function SingleFightPlan(game)
{
    const mode = StartModes().modes[StartModeId(game)];
    if (!mode?.settingsKey)
    {
        return null;
    }
    const chosen = FeatureSwitches(game)[mode.settingsKey] ?? {};
    const settings = Object.fromEntries(Object.keys(mode.settings).map((settingId) =>
    {
        return [
            settingId,
            chosen[settingId] ?? null,
        ];
    }));

    return {
        scene: mode.scene,
        settings,
    };
}
