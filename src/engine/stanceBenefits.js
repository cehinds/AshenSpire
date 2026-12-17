// Stance natural benefits (Wave 2.5): each stance gives its holder one benefit on top of the
// matchup table, which is unchanged. The numbers are data (games/ashenspire/content/fixCoreMechanics.json,
// `stanceBenefits`); this module is one function per hook and owns no state.
// A fight snapshots its rules at creation, so a fight (or run) created before this ruling has no
// `stanceBenefits` block and every function here answers "no benefit". Headless: no document,
// window or timers; no RNG.
//
//   attack    +20% damage                            AttackDamageMultiplier (profileDamageReceipt)
//   prepared  spells +25% damage                     AttackDamageMultiplier
//             under spell traditions every Spell played into a stance takes it
//   smash     +50% Poise damage                      PoiseLossAdjust (profileDamageReceipt)
//   defend    +50% Block gained, -25% Poise taken    BlockGainMultiplier, PoiseLossAdjust
//             while it holds Block, Poise stays at 1 or more against physical hits and Sweeps
//             (and magic with Ward stacks)           DefendPoiseFloor
//   counter   +25% Block gained; a saved fight with `hpReturnFraction` also returns that share
//             of the HP lost                         CounterReturnAmount
//   sweep     an attack also hits every other enemy in range at 50%
//                                                    SweepSplashTargets / SplashCarrier
//   neutral   the player draws 1 extra card at its next turn start   NeutralExtraDraw
// Stance weaknesses (theme B): a target in Prepared takes x1.25 from melee hits, one in Idle
// (no stance) x1.25 from every hit. StanceWeaknessMultiplier (an offense stage).
import { balance } from '../content/balance.js';
import * as StanceRead from '../model/stanceBenefitsRead.js';
import { ReceiptPoiseLoss } from '../model/fixCoreMechanics.js';
import { FightMagicShare } from '../model/elementIdentityRules.js';

import { configuredStance } from '../model/profileStance.js';
import { isMagicalAttack } from '../model/combatRatings.js';
import * as Engagement from './combatEngagement.js';

const STANCE_READING = balance.stanceReading;
const STANCES = STANCE_READING.stances;
const PLAYER_KIND = STANCE_READING.playerKind;
// The first turn has no earlier turn to have rested in.
const FIRST_TURN = 1;
const NO_POISE_ADJUST = Object.freeze({
    extra: 0,
    spared: 0,
});
const PHYSICAL_POISE = Object.freeze({
    combatProfile: Object.freeze({
        camp: STANCE_READING.hitRange.physicalCamp,
    }),
});

const finiteOrZero = (value) =>
    Number.isFinite(value)
        ? value
        : 0;

const isReturnHit = (carrier) => !!(carrier?.counterReturnAttack || carrier?.reflectedHit);

export function StanceBenefitRules(combatContext)
{
    return StanceRead.StanceBenefitRules(combatContext);
}

export function HeldStance(
    entity,
    carrier = null,
    combatContext = null,
)
{
    return StanceRead.HeldStance(
        entity,
        carrier,
        combatContext,
    );
}

export function AttackDamageMultiplier(
    combatContext,
    source,
    carrier,
)
{
    return StanceRead.AttackDamageMultiplier(
        combatContext,
        source,
        carrier,
    );
}

export const HitRange = (profile) => StanceRead.HitRange(profile);

export function StanceWeaknessMultiplier(
    combatContext,
    carrier,
    defendingStance,
    profile = carrier?.combatProfile,
    target = null,
)
{
    return StanceRead.StanceWeaknessMultiplier(
        combatContext,
        carrier,
        defendingStance,
        profile,
        target,
    );
}

/** Counter +25%, Defend +50%: the multiplier on the Block a card or turn-start guard grants. */
export function BlockGainMultiplier(
    combatContext,
    entity,
    card = null,
)
{
    return StanceRead.BlockGainMultiplier(
        combatContext,
        entity,
        card,
    );
}

// Smash adds poiseDamageBonus of the Poise already taken, capped at what the pool still holds.
function smashExtraPoise(
    bonusRules,
    source,
    carrier,
    combatContext,
    { taken, pool },
)
{
    const bonus = finiteOrZero(
        bonusRules[
            HeldStance(
                source,
                carrier,
                combatContext,
            )
        ]?.poiseDamageBonus,
    );
    if (!(bonus > 0))
    {
        return 0;
    }
    const headroom = Math.floor(pool) - taken;
    return Math.max(0, Math.min(Math.floor(bonus * taken), headroom));
}

// A Defend target spares the complement of poiseDamageTakenMultiplier of the total Poise loss.
function defendSparedPoise(
    bonusRules,
    defendingStance,
    total,
)
{
    const keepShare = bonusRules[StanceRead.CanonicalStance(defendingStance)]
        ?.poiseDamageTakenMultiplier;
    const spares = Number.isFinite(keepShare) && keepShare < 1;
    return spares
        ? Math.min(total, Math.floor((1 - keepShare) * total))
        : 0;
}

/**
 * The Poise a hit costs beyond what the receipt already took. `taken` is what the hit already
 * costs the pool (absorbed + drained), `pool` the Poise the target holds. Smash adds to it; a
 * Defend target then spares part of the total (the HP the hit costs is unchanged).
 * Returns { extra, spared }: add `extra` to the drain; the pool loses taken + extra - spared.
 */
export function PoiseLossAdjust(
    combatContext,
    source,
    carrier,
    defendingStance,
    {
        taken = 0,
        pool = 0,
    } = {},
)
{
    const bonusRules = StanceRead.StanceBonusRules(combatContext);
    if (!bonusRules || isReturnHit(carrier) || !(taken > 0))
    {
        return {
            ...NO_POISE_ADJUST,
        };
    }
    const extra = smashExtraPoise(
        bonusRules,
        source,
        carrier,
        combatContext,
        {
            taken,
            pool,
        },
    );
    const spared = defendSparedPoise(
        bonusRules,
        defendingStance,
        taken + extra,
    );
    return {
        extra,
        spared,
    };
}

/**
 * A hit of magic: a spell-camp carrier, or one with a magic share or a magic school (the same
 * test that makes a hit read PR).
 */
function isMagicHit(combatContext, carrier)
{
    const magicShare = Number.isFinite(carrier?.magicShare)
        ? { magicShare: carrier.magicShare }
        : {};
    const profile = {
        ...(carrier?.combatProfile || {}),
        ...magicShare,
    };
    const readsCards = !!combatContext?.registries?.cards;
    return profile.camp === STANCE_READING.hitRange.reachingCamp
        || FightMagicShare(combatContext, profile) > 0
        || (readsCards && isMagicalAttack(combatContext, carrier));
}

function isSmashCarrier(carrier)
{
    return configuredStance(carrier) === STANCES.smash
        || carrier?.combatProfile?.maneuver === STANCES.smash;
}

// A magic hit breaks the floor unless the target holds Ward stacks and poiseFloorWardMagic is set.
function magicBreaksFloor(defendRules, target)
{
    const wardKeepsFloor = finiteOrZero(defendRules.poiseFloorWardMagic) > 0
        && (target?.statuses?.ward?.stacks || 0) > 0;
    return !wardKeepsFloor;
}

/**
 * Defend (theme B): the least Poise a hit or a Poise rider leaves a Defend-stance target that
 * holds Block (`blockBefore`, the Block it held when the hit arrived). A physical hit or a Sweep
 * cannot take it below `poiseFloorWhileBlock`; a Smash always can; a magic hit can, unless Ward
 * keeps it. 0 when no floor applies (no Block, another stance, a return hit, or an old save).
 */
export function DefendPoiseFloor(
    combatContext,
    target,
    carrier,
    defendingStance,
    blockBefore = target?.block || 0,
)
{
    const defendRules = StanceRead.StanceBonusRules(combatContext)?.[STANCES.defend];
    const floor = Math.max(0, Math.floor(finiteOrZero(defendRules?.poiseFloorWhileBlock)));
    // Poise damage with no card of its own (a relic, a trigger) is physical: it keeps the floor.
    const poiseCarrier = carrier || PHYSICAL_POISE;
    const isDefending = StanceRead.CanonicalStance(defendingStance) === STANCES.defend;
    if (!floor || isReturnHit(poiseCarrier) || !isDefending || !(blockBefore > 0))
    {
        return 0;
    }
    if (isSmashCarrier(poiseCarrier))
    {
        return 0;
    }
    if (isMagicHit(combatContext, poiseCarrier) && magicBreaksFloor(defendRules, target))
    {
        return 0;
    }
    return floor;
}

/**
 * Applies DefendPoiseFloor to a damage receipt whose pool loss is poiseMitigated + poiseDrain -
 * poiseSpared: the target keeps min(pool, floor) Poise. The extra Poise kept is added to
 * poiseSpared; HP is unchanged.
 */
export function ApplyDefendPoiseFloor(
    combatContext,
    target,
    carrier,
    receipt,
)
{
    if (!receipt || receipt.evaded)
    {
        return receipt;
    }
    const floor = DefendPoiseFloor(
        combatContext,
        target,
        carrier,
        receipt.defenseStance,
    );
    const pool = Math.max(0, Math.floor(target?.persistentPoise?.value || 0));
    const kept = Math.min(pool, floor);
    const left = pool - ReceiptPoiseLoss(receipt);
    if (!(kept > 0) || left >= kept)
    {
        return receipt;
    }
    receipt.poiseSpared = (receipt.poiseSpared || 0) + (kept - left);
    receipt.defendPoiseFloor = kept;
    return receipt;
}

/**
 * Counter: the HP an attacker takes back from a hit that cost its Counter-stance target
 * `hpLoss` HP (0 when fully blocked, or for a return hit).
 */
export function CounterReturnAmount(
    combatContext,
    defendingStance,
    hpLoss,
    carrier,
)
{
    const bonusRules = StanceRead.StanceBonusRules(combatContext);
    if (!bonusRules || isReturnHit(carrier) || !(hpLoss > 0))
    {
        return 0;
    }
    const stanceRow = bonusRules[StanceRead.CanonicalStance(defendingStance)];
    return Math.floor(finiteOrZero(stanceRow?.hpReturnFraction) * hpLoss);
}

/**
 * Sweep: the share of its damage a hit also deals to every other enemy in range (0 for a splash
 * hit itself, or any other stance).
 */
export function SweepSplashFraction(
    combatContext,
    source,
    carrier,
)
{
    const bonusRules = StanceRead.StanceBonusRules(combatContext);
    if (!bonusRules || isReturnHit(carrier) || carrier?.stanceSplash)
    {
        return 0;
    }
    return finiteOrZero(
        bonusRules[
            HeldStance(
                source,
                carrier,
                combatContext,
            )
        ]?.splashFraction,
    );
}

function isSplashCandidate(
    combatContext,
    source,
    primary,
    rangeProbe,
    other,
)
{
    const isOtherFoe = other
        && other !== primary
        && other !== source
        && other.alive
        && other.kind === primary.kind;
    if (!isOtherFoe)
    {
        return false;
    }
    return Engagement.rangeHitContact(
        combatContext,
        source,
        other,
        rangeProbe,
    )?.inRange ?? true;
}

/**
 * The OTHER hostile entities a Sweep hit also strikes: alive, not the primary target, on the
 * primary's side, and inside the band the card can reach (the hit's own contact, priced without
 * the play's committed range plan). `candidates` is the primary's side, supplied by the caller.
 */
export function SweepSplashTargets(
    combatContext,
    source,
    primary,
    carrier,
    candidates,
)
{
    const sweeps = primary
        && source
        && primary.kind !== source.kind
        && SweepSplashFraction(
            combatContext,
            source,
            carrier,
        ) > 0;
    if (!sweeps)
    {
        return [];
    }
    const rangeProbe = {
        ...carrier,
    };
    delete rangeProbe.rangePlan;
    delete rangeProbe.rangeContactId;
    return candidates.filter((other) =>
        isSplashCandidate(
            combatContext,
            source,
            primary,
            rangeProbe,
            other,
        )
    );
}

/**
 * The carrier a splash hit travels as: no committed contact, range plan or crit of the main hit,
 * and the fraction its damage carries.
 */
export function SplashCarrier(
    combatContext,
    source,
    carrier,
)
{
    // Splash hits carry no flat break or committed primary contact.
    const {
        rangePlan,
        rangeContactId,
        expansionGroup,
        expansionContact,
        manualCounterSerial,
        critMultiplier,
        breakBlock,
        blockBreak,
        breakPoise,
        ...splashFields
    } = carrier;
    return {
        ...splashFields,
        stanceSplash: SweepSplashFraction(
            combatContext,
            source,
            carrier,
        ),
        proposalTargetDecisions: {},
        combatRiderTargets: [],
    };
}

/** Neutral: the extra cards a player draws at a turn start when it holds no stance. */
export function NeutralExtraDraw(
    combatContext,
    entity,
    turn,
)
{
    const bonusRules = StanceRead.StanceBonusRules(combatContext);
    if (!bonusRules || entity?.kind !== PLAYER_KIND || !(turn > FIRST_TURN))
    {
        return 0;
    }
    if (HeldStance(entity) !== STANCES.neutral)
    {
        return 0;
    }
    const extraDraw = finiteOrZero(bonusRules[STANCES.neutral]?.extraDrawNextTurn);
    return Math.max(0, Math.floor(extraDraw));
}
