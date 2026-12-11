// The one-time migration of the fixed hit-feel keys to reaction rules (combatFeel.json).
// What each rule reads is tools/hit-reaction-legacy.json; this file only follows it.
import template from './hit-reaction-legacy.json' with { type: 'json' };

const PLACEHOLDER = /\{([^}]+)\}/g;
const PATH_SEPARATOR = /\./;

function valueAt(feel, path)
{
    return path.split(PATH_SEPARATOR).reduce((value, key) => value?.[key], feel);
}

function readFrom(feel, source)
{
    const path = source.$from.replace(
        PLACEHOLDER,
        (match, inner) => valueAt(feel, inner),
    );
    const value = valueAt(feel, path);
    return Number.isFinite(source.scale)
        ? value * source.scale
        : structuredClone(value);
}

function fill(feel, node)
{
    if (Array.isArray(node))
    {
        return node.map((item) => fill(feel, item));
    }
    if (!(node instanceof Object))
    {
        return node;
    }
    if (node.$from)
    {
        return readFrom(feel, node);
    }
    return Object.fromEntries(
        Object.entries(node).map(([key, value]) => [key, fill(feel, value)]),
    );
}

/**
 * ReactionsFromLegacy(feel) → the reaction rules that play the fixed hit-feel keys unchanged.
 * @param {object} feel The old combatFeel.json rows (hitFlash, squash, knockbackPx, shake*, hitStop).
 * @returns {object[]} The ordered rules.
 */
export function ReactionsFromLegacy(feel)
{
    return fill(feel, template.rules);
}
