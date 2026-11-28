// Studio's "mistakes on the field": each problem carries the path of the field to mark red.
import { FillText, ReadPath, WholeToken } from './textFill.js';

function problem(path, template, words, text)
{
    return {
        path,
        message: FillText(text[template], words),
    };
}

function stepProblems(step, path, definition, context)
{
    const method = context.registry.catalog[step.method];
    if (!method)
    {
        return [problem(`${path}.method`, 'unknownMethod', step, context.text)];
    }
    const problems = [];
    for (const param of Object.keys(method.params))
    {
        const value = step[param];
        const token = WholeToken(value);
        const paramPath = `${path}.${param}`;
        if (value === undefined)
        {
            problems.push(problem(paramPath, 'missingParam', { method: step.method, param }, context.text));
        }
        else if (token && ReadPath(definition, token) === undefined)
        {
            problems.push(problem(paramPath, 'unknownToken', { token: value }, context.text));
        }
    }
    return problems;
}

function ruleProblems(definition, context)
{
    return definition.rules.flatMap((rule, ruleIndex) =>
    {
        const rulePath = `rules[${ruleIndex}]`;
        const known = context.registry.parent.events.includes(rule.on);
        const eventProblems = known
            ? []
            : [problem(`${rulePath}.on`, 'unknownEvent', { event: rule.on }, context.text)];
        const steps = rule.do.flatMap((step, stepIndex) =>
        {
            return stepProblems(step, `${rulePath}.do[${stepIndex}]`, definition, context);
        });
        return [
            ...eventProblems,
            ...steps,
        ];
    });
}

function requireProblems(definition, context)
{
    return definition.requires.flatMap((feature, index) =>
    {
        const path = `requires[${index}]`;
        if (!context.registry.definitions[feature])
        {
            return [problem(path, 'unknownFeature', { feature }, context.text)];
        }
        return context.registry.IsOn(feature)
            ? []
            : [problem(path, 'requiresOff', { feature }, context.text)];
    });
}

/** Every problem in one feature, as { path, message }; Studio holds Save while any remain. */
export function FieldProblems(registry, id, text)
{
    const definition = registry.definitions[id];
    const context = {
        registry,
        text,
    };
    return [
        ...requireProblems(definition, context),
        ...ruleProblems(definition, context),
    ];
}
