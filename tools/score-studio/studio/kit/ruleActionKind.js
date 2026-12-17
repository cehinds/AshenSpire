// Which do rows the rule editor shows as the effect's own fields. Pure, so tests can read it.
import { IsRawEffectAction } from '../../../../src/model/triggerRuleForms.js';

/** True when the op is a vocabulary effect the attribute amount form does not cover. */
export function IsVocabOpcode(schema, op)
{
    const isListed = (schema.effects || []).some(entry => entry.id === op);
    return isListed && !(schema.attributeOpIds || []).includes(op);
}

/** True when the do row edits the effect's own fields: a vocabulary opcode or a raw effect. */
export function IsVocabAction(schema, action)
{
    const isListed = (schema.effects || []).some(entry => entry.id === action.op);
    return IsVocabOpcode(schema, action.op) || (isListed && IsRawEffectAction(action));
}
