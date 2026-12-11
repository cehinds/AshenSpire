// The fight the single fight start mode opens: the settings the game file configures for it.
import {
    FeatureSwitches,
    StartModeId,
} from './featureState.js';

/**
 * The configured single fight, or null when the game file does not start in one.
 * @param {object} registry The normalized registry.
 * @param {object} game The game file.
 * @returns {{ scene: string, settings: Object<string, string|null> }|null} The mode's scene and
 * its chosen values by setting id.
 */
export function SingleFightPlan(registry, game)
{
    const mode = registry.startModes.modes[StartModeId(registry, game)];
    if (!mode?.settingsKey)
    {
        return null;
    }
    const chosen = FeatureSwitches(registry, game)[mode.settingsKey] ?? {};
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
