// The content-door checks of a `statOf` formula; the rules and their words are in
// games/ashenspire/content/effectGrammarConfig.json (statOf, messages).
import { effectGrammarConfig as grammar } from '../../content/generated/effectGrammarConfig.js';

const CONFIG = grammar.statOf;
const PLACEHOLDER = /\{(\w+)\}/g;

function say(template, values)
{
    return template.replace(PLACEHOLDER, (placeholder, name) => String(values[name]));
}

const HOLDS = {
    registry: (value, rule, vctx) => typeof value === grammar.types.string
        && vctx.ids[rule.registry]?.has(value) === true,
    optionalNumber: value => value === undefined || Number.isFinite(value),
};

/**
 * Report each failed check of a statOf formula through the validation context.
 * @param {object} node The formula node.
 * @param {string} path Where the node sits.
 * @param {object} vctx The validation context: err and ids.
 * @returns {void}
 */
export function ValidateStatOf(node, path, vctx)
{
    for (const rule of CONFIG.rules)
    {
        if (!HOLDS[rule.kind](node[rule.field], rule, vctx))
        {
            const fieldPath = [path, rule.field].join(CONFIG.pathSeparator);
            vctx.err(fieldPath, say(grammar.messages[rule.messageKey], node));
        }
    }
}
