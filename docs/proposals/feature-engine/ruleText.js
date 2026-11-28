// Studio's "rules in plain words": each rule as a sentence from methods.json and features.json.
import {
    FillText,
    ResolveValue,
} from './textFill.js';

const FEATURE_ID_PARAM = 'featureId';
const MODEL_FIELD_PARAM = 'modelField';

function argWord(
    value,
    paramType,
    context,
)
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

function stepSentence(step, context)
{
    const method = context.registry.catalog[step.method];
    const words = {};
    for (const [param, paramType] of Object.entries(method.params))
    {
        const value = ResolveValue(step[param], context.definition);
        words[param] = argWord(
            value,
            paramType,
            context,
        );
    }
    return FillText(method.sentence, words);
}

export function DescribeRules(registry, id)
{
    const context = {
        definition: registry.definitions[id],
        registry,
    };
    const text = registry.text;
    return context.definition.rules.map((rule) =>
    {
        const steps = rule.do.map((step) => stepSentence(step, context));
        return FillText(text.ruleLine, {
            event: registry.parent.eventWords[rule.on],
            steps: steps.join(text.stepJoiner),
        });
    });
}
