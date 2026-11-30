// A profile-combat (Core) action's hits against Evade and the preventing statuses.
// The order and spend come from preventionRules.js, which reads combatExpansionMatchups.json.
import * as Hit from './stanceHit.js';
import * as Avoidance from './combatAvoidance.js';
import { fixCoreEnabled } from '../model/fixCoreMechanics.js';
import { PreventionFirst, SpendsPerHit } from '../model/preventionRules.js';

function damagingIndexes(contacts)
{
    return contacts
        .map((contact, index) =>
            contact.effect
                ? null
                : index
        )
        .filter(index => index !== null);
}

// Spends prevention over the contacts that carry damage, in order, until no stack is left.
// A 0-damage contact meets no prevention; returns the contacts it blocked.
function spendPrevention(
    ctx,
    source,
    target,
    receipt,
    indexes,
)
{
    const amountOf = index => receipt.amounts?.[index] ?? 0;
    const damaging = indexes.filter(index => amountOf(index) > 0);
    for (const [position, index] of damaging.entries())
    {
        const outcome = Avoidance.ResolvePrevention(
            ctx,
            source,
            target,
            receipt.profile,
            amountOf(index),
        );
        if (!outcome)
        {
            return damaging.slice(0, position);
        }
        receipt.avoidance = outcome;
        if (!SpendsPerHit(ctx, outcome.prevention))
        {
            return damaging;
        }
    }
    return damaging;
}

// With hitRoll off a multi-hit action is evaded hit by hit, each hit spending one Evade stack.
function rollHits(
    ctx,
    source,
    target,
    carrier,
    receipt,
    indexes,
)
{
    const hit = Hit.resolveAttackHit(
        ctx,
        source,
        target,
        carrier,
    );
    receipt.counterAttack = hit;
    const connected = hit
        ? hit.hit
        : true;
    const perContact = Boolean(hit?.noRoll && hit.inRange && indexes.length > 1);
    const later = () =>
        Hit.resolveAttackHit(
            ctx,
            source,
            target,
            carrier,
        )?.hit !== false;
    const byIndex = new Map(indexes.map((index, order) => [
        index,
        order === 0 || !perContact
            ? connected
            : later(),
    ]));
    return {
        connected,
        perContact,
        byIndex,
    };
}

// Contacts left to roll: none when prevention took them all, and no roll at all without FixCore.
function rollOpen(
    turn,
    carrier,
    { damaging, open },
)
{
    const {
        ctx,
        source,
        target,
        receipt,
    } = turn;
    const everyOpen = {
        connected: true,
        perContact: false,
        byIndex: new Map(open.map(index => [
            index,
            true,
        ])),
    };
    if (!fixCoreEnabled(ctx) || (damaging.length > 0 && open.length === 0))
    {
        return everyOpen;
    }
    return rollHits(
        ctx,
        source,
        target,
        carrier,
        receipt,
        open,
    );
}

function settle(
    receipt,
    damaging,
    rolled,
    prevented,
)
{
    const lands = index => rolled.byIndex.get(index) === true && !prevented.includes(index);
    receipt.avoided = damaging.length > 0
        ? !damaging.some(lands)
        : !rolled.connected;
    if (damaging.length > 1 && (rolled.perContact || prevented.length > 0))
    {
        receipt.contactHits = Object.fromEntries(damaging.map(index => [
            index,
            lands(index),
        ]));
    }
    // A Counter never answers a prevented contact; an evaded one follows counter.answerEvadedHits.
    receipt.preventedContacts = prevented;
    receipt.connected = !receipt.avoided;
}

// Prevention spends on one side of the roll only: before it or after it, as the order sets.
function spendInTurn(
    spends,
    turn,
    indexes,
)
{
    if (!spends)
    {
        return [];
    }
    return spendPrevention(
        turn.ctx,
        turn.source,
        turn.target,
        turn.receipt,
        indexes,
    );
}

// Rolls the open contacts, spending prevention before or after the roll as the order sets.
function rollAndPrevent(
    turn,
    carrier,
    damaging,
)
{
    const preventionFirst = PreventionFirst(turn.ctx);
    const blockedFirst = spendInTurn(
        preventionFirst,
        turn,
        damaging,
    );
    const open = damaging.filter(index => !blockedFirst.includes(index));
    const rolled = rollOpen(
        turn,
        carrier,
        {
            damaging,
            open,
        },
    );
    const connected = open.filter(index => rolled.byIndex.get(index));
    const blockedAfter = spendInTurn(
        !preventionFirst,
        turn,
        connected,
    );
    return {
        rolled,
        prevented: [
            ...blockedFirst,
            ...blockedAfter,
        ],
    };
}

/** Rolls the hits and spends prevention on the receipt, Evade first or prevention first. */
export function ResolveProfileContacts(
    ctx,
    source,
    target,
    carrier,
    contacts,
    receipt,
)
{
    const damaging = damagingIndexes(contacts);
    const turn = {
        ctx,
        source,
        target,
        receipt,
    };
    const { rolled, prevented } = rollAndPrevent(
        turn,
        carrier,
        damaging,
    );
    settle(
        receipt,
        damaging,
        rolled,
        prevented,
    );
}
