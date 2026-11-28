// Studio's "mistakes on the field": each problem carries the path of the field to mark red.
import {
    FillText,
    ReadPath,
    WholeToken,
} from './textFill.js';

function problem(
    path,
    template,
    words,
)
{
    return {
        path,
        template,
        words,
    };
}

function paramProblem(
    step,
    param,
    definition,
)
{
    const value = step[param];
    if (value === undefined)
    {
        const words = {
            method: step.method,
            param,
        };
        return problem(
            param,
            'missingParam',
            words,
        );
    }
    const token = WholeToken(value);
    if (!token || ReadPath(definition, token) !== undefined)
    {
        return null;
    }
    const words = {
        token: value,
    };
    return problem(
        param,
        'unknownToken',
        words,
    );
}

function stepProblems(
    step,
    definition,
    registry,
)
{
    const method = registry.catalog[step.method];
    if (!method)
    {
        return [problem(
            'method',
            'unknownMethod',
            step,
        )];
    }
    return Object.keys(method.params)
        .map((param) => paramProblem(
            step,
            param,
            definition,
        ))
        .filter(Boolean);
}

function withPrefix(prefix, problems)
{
    return problems.map((found) =>
    {
        return {
            ...found,
            path: `${prefix}.${found.path}`,
        };
    });
}

function eventProblems(rule, registry)
{
    if (registry.parent.events.includes(rule.on))
    {
        return [];
    }
    const words = {
        event: rule.on,
    };
    return [problem(
        'on',
        'unknownEvent',
        words,
    )];
}

function ruleProblems(
    rule,
    definition,
    registry,
)
{
    const steps = rule.do.flatMap((step, stepIndex) =>
    {
        const found = stepProblems(
            step,
            definition,
            registry,
        );
        return withPrefix(`do[${stepIndex}]`, found);
    });
    return [
        ...eventProblems(rule, registry),
        ...steps,
    ];
}

function requireProblem(feature, registry)
{
    const words = {
        feature,
    };
    if (!registry.definitions[feature])
    {
        return problem(
            '',
            'unknownFeature',
            words,
        );
    }
    return registry.IsOn(feature)
        ? null
        : problem(
            '',
            'requiresOff',
            words,
        );
}

export function FieldProblems(registry, id)
{
    const text = registry.text;
    const definition = registry.definitions[id];
    const requires = definition.requires.map((feature, index) =>
    {
        const found = requireProblem(feature, registry);
        return found && {
            ...found,
            path: `requires[${index}]`,
        };
    });
    const rules = definition.rules.flatMap((rule, ruleIndex) =>
    {
        return withPrefix(`rules[${ruleIndex}]`, ruleProblems(
            rule,
            definition,
            registry,
        ));
    });
    return [
        ...requires.filter(Boolean),
        ...rules,
    ].map((found) => ({
        path: found.path,
        message: FillText(text[found.template], found.words),
    }));
}
