// Pure, DOM-free Backdrop Scene & Asset Library catalog and seat/node-tag simulation helpers
// for Score Studio's Unity-style Combat Backdrop Studio.
import { LAYERED_SCENES, LAYERED_SOURCES } from '../../../../../src/content/layeredEnvironments.js';
import { REGION_SETTINGS } from '../../../../../src/model/layeredEnvironments.js';
import {
    MatchBackdropRule,
    NormalizeBackdropLayer,
    NormalizeBackdropViewport,
} from '../../../../../src/model/combatBackdropOverrides.js';
import config from './backdropStudioConfig.json' with { type: 'json' };

const {
    limits,
    separators,
    strings,
} = config;

/** Returns every layered combat scene with its label, tags, and default layer count. */
export function AllBackdropScenes()
{
    return Object.values(LAYERED_SCENES ?? {}).map((scene) => ({
        id: scene.id,
        label: scene.label || scene.id,
        condition: scene.condition || strings.empty,
        interior: Boolean(scene.interior),
        layerCount: (scene.layers ?? []).length,
        tags: scene.tags ?? {},
    }));
}

/** Returns a deduplicated list of backdrop layer assets from LAYERED_SCENES / LAYERED_SOURCES. */
export function AllBackdropAssets()
{
    const seen = new Map();
    for (const scene of Object.values(LAYERED_SCENES ?? {}))
    {
        for (const layer of scene.layers ?? [])
        {
            if (!layer?.asset || seen.has(layer.asset))
            {
                continue;
            }
            const base = layer.asset.split(separators.slash).at(-1) || layer.asset;
            seen.set(layer.asset, {
                asset: layer.asset,
                label: base,
                role: layer.role,
                sceneId: scene.id,
            });
        }
    }
    for (const assetPath of Object.keys(LAYERED_SOURCES ?? {}))
    {
        if (!seen.has(assetPath))
        {
            const base = assetPath.split(separators.slash).at(-1) || assetPath;
            seen.set(assetPath, {
                asset: assetPath,
                label: base,
                role: config.layerRoles[0],
                sceneId: strings.empty,
            });
        }
    }
    return [...seen.values()];
}

/** Filters backdrop assets by search query. */
export function FilterBackdropAssets(assets, query)
{
    const needle = String(query || strings.empty).trim().toLowerCase();
    const list = !needle
        ? assets
        : assets.filter((item) => [item.label, item.asset, item.role, item.sceneId]
            .filter(Boolean)
            .join(separators.space)
            .toLowerCase()
            .includes(needle));
    return list.slice(0, limits.maxAssets);
}

/** Hydrates an editable scene draft (combining stock LAYERED_SCENES with any authored override). */
export function HydrateBackdropScene(sceneId, override)
{
    const stock = LAYERED_SCENES?.[sceneId] ?? Object.values(LAYERED_SCENES ?? {})[0];
    if (!stock && !override)
    {
        return null;
    }
    const rawLayers = Array.isArray(override?.layers) && override.layers.length
        ? override.layers
        : (stock?.layers ?? []);
    return {
        id: override?.id || stock?.id || sceneId,
        label: override?.label || stock?.label || sceneId,
        viewport: NormalizeBackdropViewport(override?.viewport),
        layers: rawLayers.map((layer, index) => NormalizeBackdropLayer(layer, index)),
    };
}

/** Simulates which scene resolves for a Seat / Region / Node Type / Tag / Time / Weather tuple. */
export function SimulateMapNodeBackdrop(sim, table)
{
    const matched = MatchBackdropRule(
        {
            seatId: sim.seatId,
            regionId: sim.regionId,
            nodeType: sim.nodeType,
            nodeTags: sim.nodeTag ? [sim.nodeTag] : [],
            terrain: sim.nodeTag,
            timeId: sim.timeId,
            weatherId: sim.weatherId,
            seedString: sim.seatId || sim.regionId,
            nodeId: sim.nodeType || sim.nodeTag,
        },
        table,
    );
    if (matched)
    {
        return {
            matchedRule: matched.rule,
            sceneId: matched.sceneId,
        };
    }
    const regionMap = REGION_SETTINGS[sim.regionId] ?? {};
    const fallbackScene = regionMap[sim.nodeTag]
        || Object.values(regionMap)[0]
        || strings.defaultSceneId;
    return {
        matchedRule: null,
        sceneId: fallbackScene,
    };
}

/** Serializes the Backdrop Studio state cleanly for games/ashenspire/content/combatBackdropOverrides.json. */
export function SerializeBackdropOverrides(scenesMap, rulesList)
{
    const cleanScenes = {};
    for (const [sceneId, scene] of Object.entries(scenesMap ?? {}))
    {
        if (!scene || typeof scene !== typeof config)
        {
            continue;
        }
        cleanScenes[sceneId] = {
            label: scene.label || sceneId,
            viewport: NormalizeBackdropViewport(scene.viewport),
            layers: (scene.layers ?? []).map((layer, idx) => NormalizeBackdropLayer(layer, idx)),
        };
    }
    return {
        version: config.overrideVersion,
        scenes: cleanScenes,
        rules: (rulesList ?? []).map((rule) => ({
            ...rule,
            weight: Math.max(1, Number(rule.weight) || limits.defaultWeight),
            nodeTags: Array.isArray(rule.nodeTags) ? rule.nodeTags.filter(Boolean) : [],
        })),
    };
}
