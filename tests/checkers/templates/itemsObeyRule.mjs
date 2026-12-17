// tests/checkers/templates/itemsObeyRule.mjs — each item keeps a rule.
// The rule probe, called with {item}, returns the problems it found; criteria: items, rule, name.

import TemplateConfig from './templates.json' with { type: 'json' };
import { CallProbe, FillPattern, RequireText, ResolveList, Result } from './templateKit.mjs';

const ITEMS_LABEL = 'items';
const NAME_LABEL = 'name';
const PROBLEM_JOINER = TemplateConfig.words.problemJoiner;

function itemResult(
    item,
    criteria,
    probes,
)
{
    const words = { item };
    const problems = CallProbe(
        criteria.rule,
        probes,
        words,
    );
    if (!Array.isArray(problems))
    {
        throw new Error(`rule probe ${criteria.rule.probe} must return a list of problems`);
    }
    return Result(
        FillPattern(criteria.name, words),
        problems.length === 0,
        problems.join(PROBLEM_JOINER),
    );
}

export function Run({ criteria, probes })
{
    RequireText(criteria.name, NAME_LABEL);
    return ResolveList(
        criteria.items,
        probes,
        ITEMS_LABEL,
    )
        .map(item =>
            itemResult(
                item,
                criteria,
                probes,
            )
        );
}
