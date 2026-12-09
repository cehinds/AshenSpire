// tools/score-studio/studio/kit/partialView.js — MVC-style HTML partial view engine.
// Loads compiled standalone `.html` partials (`partials/partials.generated.json`) and fills
// `{{{rawKey}}}` and `{{escapedKey}}` placeholders from the caller's view model.
import { EscapeHtml } from '../studioCore.js';
import partialsRegistry from './partials/partials.generated.json' with { type: 'json' };
import compConfig from './components/components.json' with { type: 'json' };

const {
    tokens: TOKENS,
    templatePatterns: PATTERNS,
} = compConfig;

const RAW_TOKEN_RE = new RegExp(PATTERNS.rawToken, PATTERNS.globalFlag);
const ESCAPED_TOKEN_RE = new RegExp(PATTERNS.escapedToken, PATTERNS.globalFlag);

export const PARTIALS = Object.freeze(
    Object.fromEntries(Object.keys(partialsRegistry).map(key => [key, key])),
);

/**
 * Renders a standalone `.html` partial view by key, filling in `{{{raw}}}` slots verbatim
 * and `{{escaped}}` slots with HTML-escaped strings from `model`.
 */
export function RenderPartial(partialKey, model = {})
{
    const template = partialsRegistry[partialKey];
    if (typeof template !== 'string')
    {
        throw new Error(
            PATTERNS.unknownPartialMessage.replace(PATTERNS.keyPlaceholder, String(partialKey)),
        );
    }
    const withRaw = template.replace(RAW_TOKEN_RE, (_match, key) =>
    {
        const value = model[key];
        return value === null || value === undefined
            ? TOKENS.empty
            : String(value);
    });
    return withRaw.replace(ESCAPED_TOKEN_RE, (_match, key) =>
    {
        const value = model[key];
        return value === null || value === undefined
            ? TOKENS.empty
            : EscapeHtml(String(value));
    });
}
