// The amount an attribute action gives, worked out for the calculator: a stored formula runs
// through the shared formula evaluator with the owner attribute, the level, every attribute and
// every derived stat as variables; an action without one keeps the old scale and flat reading.
import config from './triggerAmountPreview.json' with { type: 'json' };
import { ReadWhens } from './triggerRuleModel.js';
import {
    ApplyRounding,
    EvaluateFormula,
} from '../../../src/model/formulaEngine.js';

const { variables: VARIABLES } = config;
const NONE = 0;
const ONE = 1;

function oldFormAmount(action, ownerValue)
{
    const statTerm = action.scaleByAttribute !== false
        ? ownerValue * (action.scale ?? ONE)
        : NONE;
    return Math.floor(statTerm + (action.flat ?? NONE));
}

/**
 * The amount for one action. context is { ownerValue, level, values, defaultRounding }: values
 * maps every attribute id and derived stat id to its value in the calculator.
 */
export function PreviewAmount(action, context)
{
    if (!action[config.formulaKey])
    {
        return oldFormAmount(action, context.ownerValue);
    }
    const raw = EvaluateFormula(action[config.formulaKey], {
        ...context.values,
        [VARIABLES.owner]: context.ownerValue,
        [VARIABLES.level]: context.level,
    });
    return ApplyRounding(raw, action[config.roundingKey] || context.defaultRounding);
}

/** The events a rule's WHEN names, as one line. */
export function WhenText(when)
{
    return ReadWhens(when).join(config.whenJoin);
}
