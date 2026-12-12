// Edits to the start mode and its settings in a game file's feature switches. A value equal to its
// default is removed, so choosing the default again returns the file unchanged.
import { FeatureSwitches } from './featureState.js';

function tidied(
    registry,
    game,
    switches,
)
{
    const next = structuredClone(game);
    if (Object.keys(switches).length > 0)
    {
        next[registry.stateKey] = switches;
    }
    else
    {
        delete next[registry.stateKey];
    }

    return next;
}

/**
 * The game file with its start mode set; the registry's default mode is stored as nothing.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @param {string} modeId The start mode id.
 * @returns {object} A new game file.
 */
export function WithStartMode(
    registry,
    game,
    modeId,
)
{
    const switches = structuredClone(FeatureSwitches(registry, game));
    if (modeId === registry.startModes.default)
    {
        delete switches[registry.startModeKey];
    }
    else
    {
        switches[registry.startModeKey] = modeId;
    }

    return tidied(
        registry,
        game,
        switches,
    );
}

/**
 * The game file with one setting of a start mode set; an empty value removes it.
 * @param {object} registry The feature registry.
 * @param {object} game The game file.
 * @param {string} modeId The start mode id.
 * @param {string} settingId The mode setting id.
 * @param {*} value The value to copy.
 * @returns {object} A new game file.
 */
export function WithModeSetting(
    registry,
    game,
    modeId,
    settingId,
    value,
)
{
    const mode = registry.startModes.modes[modeId];
    const switches = structuredClone(FeatureSwitches(registry, game));
    const settings = switches[mode.settingsKey] ?? {};
    if (value)
    {
        settings[settingId] = value;
    }
    else
    {
        delete settings[settingId];
    }
    if (Object.keys(settings).length > 0)
    {
        switches[mode.settingsKey] = settings;
    }
    else
    {
        delete switches[mode.settingsKey];
    }

    return tidied(
        registry,
        game,
        switches,
    );
}
