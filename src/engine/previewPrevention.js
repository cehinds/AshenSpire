// Detached previews of Invulnerability and Decoy, hit by hit, following the same prevention
// rules as live play (preventionRules.js): Evade first or prevention first, per hit or per action.
// Read cyclic engine exports when invoked, never during initialization.
import * as Matchups from './combatMatchups.js';
import * as ProfileCombat from './gameProfileCombat.js';
import { PreventionFirst, SpendsPerHit } from '../model/preventionRules.js';

const FORECAST = Object.freeze({ forecast: true });

// Spends one detached stack as ResolvePrevention does live, so a later hit meets one fewer.
function spendPreviewPrevention(defender, status)
{
    const held = defender.statuses[status];
    defender.statuses = {
        ...defender.statuses,
        [status]: {
            ...held,
            stacks: held.stacks - 1,
        },
    };
}

// A per-action verdict this source already paid for covers its later hits.
function paidForAction(
    ctx,
    memo,
    source,
)
{
    const earlier = memo.prevention;
    return earlier?.source === source && !SpendsPerHit(ctx, earlier.status)
        ? earlier.status
        : null;
}

// Under the Evade-first rule a hit Evade takes never reaches prevention. Only a certain Evade
// (0% hit chance) counts; a chance-based one is assumed to miss and the hit meets prevention.
function evadedFirst(
    ctx,
    hit,
    defender,
)
{
    if (PreventionFirst(ctx))
    {
        return false;
    }
    const attacker = hit.attacker || hit.source;
    const receipt = ProfileCombat.profileDamageReceipt(
        ctx,
        attacker,
        defender,
        hit.amount,
        hit.carrier,
        FORECAST,
    );
    return receipt.evaded === true;
}

/**
 * The status that blocks one detached hit, or null, spending stacks as live play does.
 * `memo` keeps the action's verdict (a preview state or a forecast row); `defender` is the copy
 * whose stacks it spends; `hit` is { source, attacker, carrier, amount }.
 */
export function PreviewHitBlocked(
    memo,
    defender,
    ctx,
    hit,
)
{
    const paid = paidForAction(
        ctx,
        memo,
        hit.source,
    );
    const held = paid
        || (defender && Matchups.PreventionFor(
            ctx,
            defender,
            hit.carrier,
            hit.amount,
        ));
    if (
        !held || evadedFirst(
            ctx,
            hit,
            defender,
        )
    )
    {
        return null;
    }
    if (paid)
    {
        return paid;
    }
    spendPreviewPrevention(defender, held);
    memo.prevention = {
        source: hit.source,
        status: held,
    };
    return held;
}

/** A detached hit a prevention blocked: no HP, Block or Poise moves. */
export function PreventedHitReceipt(status)
{
    return {
        amount: 0,
        raw: 0,
        hpLoss: 0,
        evaded: false,
        hitChance: 1,
        uncertain: false,
        hpLossBounds: [
            0,
            0,
        ],
        damageReceipt: {
            hits: [],
        },
        prevention: status,
    };
}
