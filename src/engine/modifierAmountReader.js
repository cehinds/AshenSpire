// Gives a fight the reader that turns a modifier's formula amount into a number, so every
// modifier application reads formulas the way the combat does.
import { EvalModifierAmount } from './actions/actionTargets.js';

/** Sets combat.evalModifierAmount(amount, { owner, target, card, cardTags }). */
export function AttachModifierAmountReader(combat)
{
    combat.evalModifierAmount = (amount, reading) => EvalModifierAmount(combat, amount, reading);
}
