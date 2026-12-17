// The registries an item card previews with: the Studio's own, with the module settings the open
// project's switched-off features set, so a card shows what that project's game would show.
import config from './projectOwnedItems.json' with { type: 'json' };
import { gameFeatures } from '../engineAdapter.js';
import { ContentPathEnding } from './projectContentPaths.js';
import { EffectiveGame } from '../../../engine/core/features/featureGraph.js';
import { NormalizeRegistry } from '../../../engine/core/features/featureState.js';

const featureRegistry = NormalizeRegistry(gameFeatures);
const memo = {
    text: null,
    flags: null,
};

function parseGame(text)
{
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return null;
    }
}

function isSettings(value)
{
    return value !== null && typeof value === config.objectType;
}

// The modules whose settings a switched-off feature changed, each as the settings it set.
function flaggedModules(text)
{
    const game = parseGame(text);
    if (!game)
    {
        return {};
    }
    const written = game[featureRegistry.keys.modules] ?? {};
    const effective = EffectiveGame(featureRegistry, game)[featureRegistry.keys.modules] ?? {};
    return Object.fromEntries(Object.entries(effective)
        .filter(([name, settings]) => isSettings(settings))
        .filter(([name, settings]) => JSON.stringify(settings) !== JSON.stringify(written[name])));
}

function flagsFor(text)
{
    if (memo.text !== text)
    {
        memo.text = text;
        memo.flags = flaggedModules(text);
    }
    return memo.flags;
}

function withFlags(profile, flags)
{
    const modules = { ...profile.modules };
    for (const [name, settings] of Object.entries(flags))
    {
        modules[name] = {
            ...modules[name],
            ...settings,
        };
    }
    return {
        ...profile,
        modules,
    };
}

/**
 * Registries for previewing an item card under the open project's features.
 * @param {object} registries The Studio's registries.
 * @param {object} content The project's game content, path to text.
 * @returns {object} The same registries when the project switches nothing off.
 */
export function ProjectPreviewRegistries(registries, content)
{
    const text = content?.[ContentPathEnding(content, config.files.game)];
    const flags = typeof text === config.textType
        ? flagsFor(text)
        : {};
    if (Object.keys(flags).length === 0 || !registries.gameProfile)
    {
        return registries;
    }
    return {
        ...registries,
        gameProfile: withFlags(registries.gameProfile, flags),
    };
}
