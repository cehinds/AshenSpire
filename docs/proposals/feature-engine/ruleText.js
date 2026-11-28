// Studio's "rules in plain words": each rule as a sentence built from methods.json and features.json.
import { FillText, ResolveValue } from './textFill.js';

const FEATURE_ID_PARAM = 'featureId';
const MODEL_FIELD_PARAM = 'modelField';

function argWord(value, paramType, context)
{
    if (paramType === MODEL_FIELD_PARAM)
    {
        return context.definition.model[value]?.label ?? value;
    }
    if (paramType === FEATURE_ID_PARAM)
    {
        return context.registry.definitions[value]?.text.name ?? value;
    }
    return value;
}

function stepSentence(step, definition, registry)
{
    const method = registry.catalog[step.method];
    const words = {};
    for (const [param, paramType] of Object.entries(method.params))
    {
        const value = ResolveValue(step[param], definition);
        words[param] = argWord(value, paramType, {
            definition,
            registry,
        });
    }
    return FillText(method.sentence, words);
}

/** One plain sentence per rule, e.g. "When you take damage: absorb 5 damage per stack." */
export function DescribeRules(registry, id, text)
{
    const definition = registry.definitions[id];
    return definition.rules.map((rule) =>
    {
        const steps = rule.do.map((step) => stepSentence(step, definition, registry));
        return FillText(text.ruleLine, {
            event: registry.parent.eventWords[rule.on],
            steps: steps.join(text.stepJoiner),
        });
    });
}
