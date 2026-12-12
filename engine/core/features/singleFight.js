// The fight the single fight start mode opens: the settings the game file configures for it.
import { FeatureSwitches, StartModeId } from './featureState.js';

/**
 * The configured single fight, or null when the game file does not start in one.
 * @param {object} registry The normalized registry.
 * @param {object} game The game file.
 * @returns {{ scene: string, settings: Object<string, string|null>, classId: string|null,
 * encounter: object }|null} The mode's scene, its chosen values by setting id, the player's class
 * id, the scenes a win and a loss lead to, and the encounter record that holds the chosen enemy.
 */
export function SingleFightPlan(registry, game)
{
    const mode = registry.startModes.modes[StartModeId(registry, game)];
    if (!mode?.settingsKey)
    {
        return null;
    }
    const chosen = FeatureSwitches(registry, game)[mode.settingsKey] ?? {};
    const settings = Object.fromEntries(
        Object.keys(mode.settings).map((settingId) =>
        {
            return [
                settingId,
                chosen[settingId] ?? null,
            ];
        }),
    );

    const { encounter } = mode;

    const transitions = game[registry.keys.scenes]?.[mode.scene]?.[registry.keys.transitions] ?? {};

    return {
        scene: mode.scene,
        settings,
        victoryResult: encounter.victoryResult,
        victoryScene: transitions[encounter.victoryTransition] ?? null,
        defeatScene: transitions[encounter.defeatTransition] ?? null,
        classId: settings[encounter.characterSetting],
        encounter: {
            ...encounter.fields,
            id: encounter.id,
            pool: encounter.pool,
            enemies: [settings[encounter.enemySetting]],
        },
    };
}

/**
 * The scene a finished fight leads to: the plan's win scene for the winning result,
 * else its loss scene.
 * @param {object} plan The single-fight plan.
 * @param {string} result The fight result.
 * @returns {string} The id of the next scene.
 */
export function SingleFightExit(plan, result)
{
    return result === plan.victoryResult
        ? plan.victoryScene
        : plan.defeatScene;
}
