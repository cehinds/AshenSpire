// tools/score-studio/studio/kit/components/attrUtils.js — shared attribute & class serialization
// utilities for standalone Studio HTML component partials.
import { EscapeHtml } from '../../studioCore.js';
import compConfig from './components.json' with { type: 'json' };

const {
    attrs: ATTRS,
    tokens: TOKENS,
} = compConfig;

/** Joins truthy CSS class tokens with a single space. */
export function ClassNames(...parts)
{
    return parts.filter(Boolean).join(TOKENS.space);
}

/** Joins an array of rendered HTML fragments into a single HTML string. */
export function JoinHtml(parts = [])
{
    return (Array.isArray(parts) ? parts : [parts])
        .filter(part => part !== null && part !== undefined && part !== TOKENS.empty)
        .join(TOKENS.empty);
}

/** Renders a single escaped HTML attribute (`name="value"`) when value is non-null/defined. */
export function AttrHtml(name, value)
{
    if (value === null || value === undefined || value === TOKENS.empty)
    {
        return TOKENS.empty;
    }
    const safe = EscapeHtml(String(value));
    return `${TOKENS.space}${name}${TOKENS.equals}${TOKENS.quote}${safe}${TOKENS.quote}`;
}

/** Renders a boolean HTML attribute (` disabled`, ` checked`, ` selected`) when flag is truthy. */
export function BoolAttrHtml(name, enabled)
{
    return enabled
        ? `${TOKENS.space}${name}`
        : TOKENS.empty;
}

/** Serializes a plain map of `{ key: value }` into ` data-<key>="<escaped>"` attributes. */
export function DataAttrsHtml(dataset = null)
{
    if (!dataset || typeof dataset !== 'object')
    {
        return TOKENS.empty;
    }
    return Object.entries(dataset)
        .map(([key, value]) =>
        {
            if (value === null || value === undefined)
            {
                return TOKENS.empty;
            }
            if (value === TOKENS.empty)
            {
                return `${TOKENS.space}${TOKENS.dataPrefix}${key}`;
            }
            return AttrHtml(`${TOKENS.dataPrefix}${key}`, value);
        })
        .join(TOKENS.empty);
}

/** Serializes common HTML attributes shared by interactive controls. */
export function CommonAttrsHtml({
    id = null,
    className = null,
    title = null,
    style = null,
    data = null,
} = {})
{
    return JoinHtml([
        AttrHtml(ATTRS.id, id),
        AttrHtml(ATTRS.className, className),
        AttrHtml(ATTRS.title, title),
        AttrHtml(ATTRS.style, style),
        DataAttrsHtml(data),
    ]);
}
