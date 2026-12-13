// Active campaign overlays live above the unchanged shared UI vocabulary.
import { uiConfig } from '../config/generated/ui.js';
import { thaw } from '../config/authored.js';
import {
    actTitle as baseTitle,
    actPlate,
    ACT_NAME_COUNT,
    legendEntries as baseLegend,
    nodeName as baseName,
    nodeBlurb as baseBlurb,
} from './uiContent.js';

const { components } = uiConfig.presentation.uiContent;
const worlds = components.worldStyles;
function overlayWorld(parent, profile)
{
    const nodes = { ...parent.nodes };
    for (const [kind, labels] of Object.entries(profile.nodes ?? {}))
    {
        nodes[kind] = { ...nodes[kind], ...labels };
    }
    return {
        ...parent,
        ...profile,
        palette: { ...parent.palette, ...profile.palette },
        scenes: { ...parent.scenes, ...profile.scenes },
        acts: { ...parent.acts, ...profile.acts },
        nodes,
    };
}

/**
 * Resolve profile overrides without mutating the authored graph.
 * @param {object} library World profiles in a game or Studio draft.
 * @param {string} key Profile to resolve.
 * @returns {object|undefined} Effective values, or undefined for original or broken links.
 */
export function ResolveWorld(library, key = library?.active)
{
    const chain = [];
    const visited = new Set();
    while (key)
    {
        if (visited.has(key) || !Object.hasOwn(library?.profiles ?? {}, key))
        {
            return undefined;
        }
        visited.add(key);
        const profile = library.profiles[key];
        if (!profile)
        {
            return undefined;
        }
        chain.push(profile);
        key = profile.inherits;
    }
    return chain.length
        ? chain.reverse().reduce(overlayWorld, {})
        : undefined;
}

export const ActiveWorld = ResolveWorld(worlds);

function worldNodes()
{
    const nodes = thaw(components.nodeTypes);
    for (const [kind, labels] of Object.entries(ActiveWorld?.nodes ?? {}))
    {
        if (Object.hasOwn(nodes, kind))
        {
            Object.assign(nodes[kind], labels);
        }
    }
    return nodes;
}

export const NODE_TYPES = worldNodes();
export const ACT_NAMES = { ...thaw(components.actNames), ...ActiveWorld?.acts };
export const nodeName = type => baseName(type, NODE_TYPES);
export const nodeBlurb = type => baseBlurb(type, NODE_TYPES);
export const legendEntries = () => baseLegend(NODE_TYPES);
/** An explicit profile title replaces the seat name for its own act only. */
export function actTitle(number, seat)
{
    const renamed = ActiveWorld?.acts[actPlate(number, ACT_NAME_COUNT)];
    return baseTitle(number, renamed ? null : seat, ACT_NAMES);
}
