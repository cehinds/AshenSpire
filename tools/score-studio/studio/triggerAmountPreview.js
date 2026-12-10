// The amount an attribute action gives, for the calculator: always the engine's own pricing.
import config from './triggerAmountPreview.json' with { type: 'json' };
import { ReadWhens } from './triggerRuleModel.js';
import { ActionAmount } from '../../../src/engine/attributeTriggers.js';

/**
 * The amount for one action, priced by the engine function combat uses. context is
 * { ownerValue, level, attributes, values, vocab }: attributes maps attribute ids to their values
 * in the calculator, values the derived stats by their term id, vocab the action formula vocab.
 */
export function PreviewAmount(action, context)
{
    const owner = {
        level: context.level,
        attributes: {
            ...context.values,
            ...context.attributes,
        },
    };
    return ActionAmount(action, context.ownerValue, owner, context.vocab);
}

/** The events a rule's WHEN names, as one line. */
export function WhenText(when)
{
    return ReadWhens(when).join(config.whenJoin);
}
