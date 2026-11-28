// One class runs every feature: it reads the JSON rules and calls general methods. No per-feature code.
import { GeneralMethods } from './generalMethods.js';
import { NormaliseModel } from './featureModel.js';

const TOKEN_PATTERN = /\{([a-zA-Z0-9_.]+)\}/g;
const WHOLE_TOKEN_PATTERN = /^\{([a-zA-Z0-9_.]+)\}$/;

function readPath(source, path)
{
    return path.split('.').reduce((value, key) => value?.[key], source);
}

function resolveArg(arg, definition)
{
    const whole = typeof arg === 'string'
        ? arg.match(WHOLE_TOKEN_PATTERN)
        : null;
    return whole
        ? readPath(definition, whole[1])
        : arg;
}

function resolveArgs(step, definition)
{
    const args = {};
    for (const [key, arg] of Object.entries(step))
    {
        args[key] = resolveArg(arg, definition);
    }
    return args;
}

export class Feature
{
    /** `definition` is the merged JSON; `isOn` is the registry's answer, requires included. */
    constructor(definition, isOn)
    {
        this.definition = definition;
        this.id = definition.id;
        this.isOn = isOn;
    }

    /** Runs this feature's rules for one event; an off feature does nothing. */
    Handle(eventName, context)
    {
        if (!this.isOn)
        {
            return;
        }
        const rules = this.definition.rules.filter((rule) => rule.on === eventName);
        for (const rule of rules)
        {
            this.runSteps(rule.do, context);
        }
        NormaliseModel(context.model, this.definition.model);
    }

    runSteps(steps, context)
    {
        for (const step of steps)
        {
            const args = resolveArgs(step, this.definition);
            GeneralMethods[step.method](context, args);
        }
    }

    /** The player-facing tooltip with every {token} filled from this feature's JSON. */
    Describe()
    {
        return this.definition.text.tooltip
            .replace(TOKEN_PATTERN, (match, path) => readPath(this.definition, path) ?? match);
    }

    /** What the rest of the game reads when the feature is off, from its JSON. */
    WhenOff()
    {
        return this.definition.whenOff;
    }
}
