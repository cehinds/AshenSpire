// Which hand cards would meet a highlighted trigger's condition if played next. A trigger opts in
// with the flag the rules name; the card is tried against the trigger's own condition, so a
// chain trigger glows the cards that would continue the chain. Tunables: combatRules.handGlow.
import { evalPredicate } from './triggers.js';
import { propertyMountsOf } from './properties.js';
import { PowersOf } from './powers.js';

const EMPTY = [];

function rulesOf(ctx)
{
    return ctx.registries.balance.combatRules.handGlow;
}

function mountedTriggers(ctx, owner)
{
    const mounts = Object.values(propertyMountsOf(ctx, owner) || {});
    return mounts.flatMap((mount) => mount.triggers || EMPTY);
}

function powerTriggers(ctx, owner)
{
    return PowersOf(ctx, owner).flatMap((power) => power.triggers || EMPTY);
}

/** The highlighted triggers the owner holds: from worn gear and relics, and from played Powers. */
export function HighlightTriggers(ctx, owner)
{
    const rules = rulesOf(ctx);
    return [
        ...mountedTriggers(ctx, owner),
        ...powerTriggers(ctx, owner),
    ].filter((trigger) => trigger[rules.triggerFlag] === true
        && rules.events.includes(trigger.on)
        && trigger.if);
}

/** Whether playing `card` next would meet the condition of any highlighted trigger. */
export function GlowsForCard(ctx, owner, card)
{
    return HighlightTriggers(ctx, owner)
        .some((trigger) => evalPredicate(ctx, trigger.if, {
            owner,
            source: owner,
            card,
        }));
}

/** The class and colour the hand paints a glowing card with. */
export function HandGlowLook(registries)
{
    const { className, colorVar, color } = registries.balance.combatRules.handGlow;
    return {
        className,
        colorVar,
        color,
    };
}
