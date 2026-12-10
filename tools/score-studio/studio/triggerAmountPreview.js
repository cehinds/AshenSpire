// The amount an attribute action gives, worked out for the calculator: a stored formula runs
// through the shared formula evaluator with the owner attribute, the level, every attribute and
// every derived stat as variables; an action without one keeps the old scale and flat reading.
import config from './triggerAmountPreview.json' with { type: 'json' };
import { ReadWhens } from './triggerRuleModel.js';
import {
    ApplyRounding,
    EvaluateFormula,
} from '../../../src/model/formulaEngine.js';
import {
    EvaluateActionFormula,
    IsStatFormula,
} from '../../../src/model/actionFormula.js';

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

function formulaAmount(action, context)
{
    const formula = action[config.formulaKey];
    if (IsStatFormula(formula))
    {
        const owner = {
            level: context.level,
            attributes: {
                ...context.values,
                ...context.attributes,
            },
        };
        return ApplyRounding(
            EvaluateActionFormula(formula, owner, context.vocab),
            action[config.roundingKey],
        );
    }
    const raw = EvaluateFormula(formula, {
        ...context.values,
        [VARIABLES.owner]: context.ownerValue,
        [VARIABLES.level]: context.level,
    });
    return ApplyRounding(raw, action[config.roundingKey] || context.defaultRounding);
}

/**
 * The amount for one action. context is { ownerValue, level, attributes, values, vocab,
 * defaultRounding }: attributes maps attribute ids to their values in the calculator, values the
 * derived stats by their term id (hp, mana, stamina), and vocab is the action formula vocab.
 */
export function PreviewAmount(action, context)
{
    if (!action[config.formulaKey])
    {
        return oldFormAmount(action, context.ownerValue);
    }
    return formulaAmount(action, context);
}

/** The events a rule's WHEN names, as one line. */
export function WhenText(when)
{
    return ReadWhens(when).join(config.whenJoin);
}
