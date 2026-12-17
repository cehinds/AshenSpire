// The pure side of saving and importing one triggered rule: is it changed from the saved copy,
// what a save of just this rule sends, and what an imported file holds.
import config from './ruleSaveModel.json' with { type: 'json' };
import { SingleAttributeSave } from './attributeSaveModel.js';

const FIELDS = config.fields;

function sameValue(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

function savedAttribute(saved, attributeId)
{
    return saved?.[FIELDS.attributes]?.find(entry => entry.id === attributeId);
}

function savedRules(saved, attributeId)
{
    return savedAttribute(saved, attributeId)?.[FIELDS.triggeredRules] ?? [];
}

/** True when the rule is not in the saved copy as it stands; false when nothing is saved yet. */
export function IsRuleDirty({
    saved,
    rule,
    attributeId,
})
{
    if (!saved)
    {
        return false;
    }
    const match = savedRules(saved, attributeId).find(entry => entry[FIELDS.id] === rule[FIELDS.id]);
    return !sameValue(match, rule);
}

function withRule(rules, rule)
{
    const exists = rules.some(entry => entry[FIELDS.id] === rule[FIELDS.id]);
    return exists
        ? rules.map(entry => (
            entry[FIELDS.id] === rule[FIELDS.id]
                ? rule
                : entry
        ))
        : [...rules, rule];
}

/** The saved copy with only this rule written: it replaces its saved self, or is added last. */
export function RuleSaveData({
    saved,
    rule,
    attributeId,
})
{
    const attribute = savedAttribute(saved, attributeId);
    if (!attribute)
    {
        return saved;
    }
    return {
        ...saved,
        [FIELDS.attributes]: SingleAttributeSave(saved[FIELDS.attributes], {
            ...attribute,
            [FIELDS.triggeredRules]: withRule(savedRules(saved, attributeId), rule),
        }),
    };
}

/** The rule in an imported file's text, or the code of what is wrong with it. */
export function ReadRuleImport(text)
{
    let parsed;
    try
    {
        parsed = JSON.parse(text);
    }
    catch
    {
        return { code: config.codes.badJson };
    }
    const isRule = parsed !== null && typeof parsed === config.objectType && !Array.isArray(parsed);
    return isRule
        ? { rule: parsed }
        : { code: config.codes.notObject };
}
