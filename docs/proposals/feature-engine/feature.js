// One class runs every feature from its JSON rules; there is no per-feature code.
import { NormaliseModel } from './featureModel.js';
import { GeneralMethods } from './generalMethods.js';
import {
    FillText,
    ResolveValue,
} from './textFill.js';

function resolveArgs(step, definition)
{
    const args = {};
    for (const [key, value] of Object.entries(step))
    {
        args[key] = ResolveValue(value, definition);
    }
    return args;
}

export class Feature
{
    constructor(definition, isOn)
    {
        this.definition = definition;
        this.id = definition.id;
        this.isOn = isOn;
    }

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

    Describe()
    {
        return FillText(this.definition.text.tooltip, this.definition);
    }

    WhenOff()
    {
        return this.definition.whenOff;
    }
}
