// Natural stance readers shared by the live receipt and detached first-play probes.
// Stance ids, aliases and ranges come from games/ashenspire/content/settings/stances.json#balanceStanceReading.
import { balance } from '../content/balance.js';
import { fixCoreEnabled } from './fixCoreMechanics.js';
import { fixCoreRules } from './fixCoreRulesCache.js';
import { stanceOf } from './stanceRules.js';
import { BenefitStance } from './profileStance.js';
import { RowBenefitStance } from './stanceTriangle.js';
import { isSpellCard } from './combatCardProfile.js';
import { SpellTraditionsActive } from './spellTraditions.js';
import { StanceBenefitsEnabled } from './simpleCombatFlags.js';

const STANCE_READING = balance.stanceReading;
const STANCES = STANCE_READING.stances;
const HIT_RANGE = STANCE_READING.hitRange;
const NO_BONUS = STANCE_READING.noBonusMultiplier;

export const STANCE_ALIASES = STANCE_READING.stanceAliases;

const finiteOrZero = (value) =>
    Number.isFinite(value)
        ? value
        : 0;

const isReturnHit = (carrier) => !!(carrier?.counterReturnAttack || carrier?.reflectedHit);

/** A stance id read through its alias: `casting` reads as `prepared`, and so on. */
export function CanonicalStance(stance)
{
    return STANCE_ALIASES[stance] || stance;
}

/**
 * The `stanceBenefits` block this fight plays under, or null (not Core 2, or a fight
 * created before the ruling).
 */
export function StanceBenefitRules(combatContext)
{
    if (!fixCoreEnabled(combatContext))
    {
        return null;
    }
    const benefitRows = fixCoreRules(combatContext)?.stanceBenefits;
    return benefitRows?.version === STANCE_READING.benefitsVersion
        ? benefitRows
        : null;
}

/**
 * The rows each stance's own bonus reads: null when stances.builtInBenefits is off.
 * Weaknesses keep StanceBenefitRules.
 */
export function StanceBonusRules(combatContext)
{
    if (!StanceBenefitsEnabled(combatContext))
    {
        return null;
    }
    return StanceBenefitRules(combatContext);
}

/**
 * The stance a unit acts from: the card or move it plays (playing it enters it), else the
 * stance it holds, else neutral. Under the triangle an old maneuver's tag (Counter, Sweep,
 * Prepared) names the row, so those bonuses ride the tag, not the stance.
 */
export function HeldStance(
    entity,
    carrier = null,
    combatContext = null,
)
{
    const enteredStance = carrier && stanceOf(
            carrier,
            entity,
            combatContext,
        )
        ? BenefitStance(carrier, combatContext)
        : null;
    const heldStance = enteredStance || RowBenefitStance(entity?.combatStance) || STANCES.neutral;
    return CanonicalStance(heldStance);
}

/**
 * The stance row whose damage bonus a hit reads: under spell traditions a Spell played into a
 * stance (a mirrored Strike, Smash or Sweep included) reads Prepared, never the basic's row;
 * anything else reads the stance it acts from.
 */
function damageStance(
    combatContext,
    source,
    carrier,
)
{
    const readsPrepared = SpellTraditionsActive(combatContext)
        && isSpellCard(carrier)
        && stanceOf(carrier, source);
    return readsPrepared
        ? STANCES.prepared
        : HeldStance(
            source,
            carrier,
            combatContext,
        );
}

/**
 * Attack +20%, Prepared +25%: the multiplier on a hit's damage before the defender's stance,
 * Block and Poise. No bonus for a return hit.
 */
export function AttackDamageMultiplier(
    combatContext,
    source,
    carrier,
)
{
    const bonusRules = StanceBonusRules(combatContext);
    if (!bonusRules || isReturnHit(carrier))
    {
        return NO_BONUS;
    }
    const stanceRow = bonusRules[
        damageStance(
            combatContext,
            source,
            carrier,
        )
    ];
    return finiteOrZero(stanceRow?.damageMultiplier) || NO_BONUS;
}

/** The stance multiplier on the Block a card or turn-start protection grants. */
export function BlockGainMultiplier(
    combatContext,
    entity,
    card = null,
)
{
    const bonusRules = StanceBonusRules(combatContext);
    if (!bonusRules)
    {
        return NO_BONUS;
    }
    const stanceRow = bonusRules[
        HeldStance(
            entity,
            card,
            combatContext,
        )
    ];
    return finiteOrZero(stanceRow?.blockMultiplier) || NO_BONUS;
}

/**
 * The range a hit is delivered at: its authored range, else the engine's default for a card or
 * move that names none (expandedEnemyMove, combatCardTactics.js): a Ranged maneuver or a spell
 * reaches, everything else is melee. So core.strike and core.smash are melee.
 */
export function HitRange(profile = {})
{
    if (profile?.range)
    {
        return profile.range;
    }
    const reaches = profile?.maneuver === HIT_RANGE.reachingManeuver
        || profile?.camp === HIT_RANGE.reachingCamp;
    return reaches
        ? HIT_RANGE.reach
        : HIT_RANGE.melee;
}

/**
 * Stance weakness (theme B): the multiplier on a hit against a target holding the defending
 * stance. Prepared takes `prepared.meleeDamageTakenMultiplier` from a melee hit; Idle (no
 * stance) takes `neutral.damageTakenMultiplier` from every hit. No change for a return hit,
 * another stance, or a fight saved without the key.
 */
export function StanceWeaknessMultiplier(
    combatContext,
    carrier,
    defendingStance,
    profile = carrier?.combatProfile,
    target = null,
)
{
    const benefitRules = StanceBenefitRules(combatContext);
    // A preview whose target's intent cannot be read hides its stance: unknown is no weakness.
    if (!benefitRules || isReturnHit(carrier) || target?.combatStanceUnknown)
    {
        return NO_BONUS;
    }
    const stance = CanonicalStance(defendingStance) || STANCES.neutral;
    const meleeOnPrepared = stance === STANCES.prepared && HitRange(profile) === HIT_RANGE.melee;
    if (meleeOnPrepared)
    {
        return finiteOrZero(benefitRules[STANCES.prepared]?.meleeDamageTakenMultiplier) || NO_BONUS;
    }
    if (stance === STANCES.neutral || stance === STANCES.idle)
    {
        return finiteOrZero(benefitRules[STANCES.neutral]?.damageTakenMultiplier) || NO_BONUS;
    }
    return NO_BONUS;
}
