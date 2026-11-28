// Checks player-facing text against the owner's copy rules, which live in JSON (wording.json).
// A rule is { kind, pattern, flags, forms, limit, message }; `forms` limits it to some columns.
import { FillTemplate } from '../../../src/model/textTemplate.js';

const GLOBAL_FLAG = 'g';

function appliesTo(rule, form)
{
    return !rule.forms || rule.forms.includes(form);
}

function matchCount(text, rule)
{
    const flags = `${rule.flags ?? ''}${GLOBAL_FLAG}`;
    return [...text.matchAll(new RegExp(rule.pattern, flags))].length;
}

// The broken rule's message for `text`, or null when the rule holds.
const CHECKS = {
    pattern: (text, rule) =>
    {
        const found = new RegExp(rule.pattern, rule.flags).test(text);
        return found
            ? FillTemplate(rule.message, {})
            : null;
    },
    maxLength: (text, rule) =>
    {
        const values = {
            limit: rule.limit,
            length: text.length,
        };
        return text.length > rule.limit
            ? FillTemplate(rule.message, values)
            : null;
    },
    maxMatches: (text, rule) =>
    {
        const count = matchCount(text, rule);
        const values = {
            limit: rule.limit,
            count,
        };
        return count > rule.limit
            ? FillTemplate(rule.message, values)
            : null;
    },
};

// The messages of every rule `text` breaks in column `form`; blank text breaks none.
export function LintCopy(
    text,
    form,
    rules,
)
{
    const source = String(text ?? '');
    if (!source)
    {
        return [];
    }
    return rules
        .filter((rule) => appliesTo(rule, form))
        .map((rule) => CHECKS[rule.kind](source, rule))
        .filter(Boolean);
}
