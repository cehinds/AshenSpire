import { fixCoreEnabled, fixCoreReactionRules, FixCoreHitRollOff } from './fixCoreMechanics.js';
import { fixCoreRules } from './fixCoreRulesCache.js';
import { stanceRules } from '../content/stanceRules.js';
import { cardPreparationCategory } from './cardClassification.js';
import { combatProfileFor, isSpellCard } from './combatCardProfile.js';
import { core2ActionPolicyEnabled } from './core2ActionPolicy.js';
import { gameContent } from './gameProfile.js';
import { characterTags } from '../../engine/kernel/gameConfig.js';
import { ChannelRowValue } from './channelRowValue.js';
import { mirroredManeuver, MIRRORED_TYPES, configuredStance } from './profileStance.js';
import { TriangleRules } from './stanceTriangle.js';
import { SameStanceDiscountEnabled } from './simpleCombatFlags.js';
export { mirroredManeuver };

export function stanceRulesFor(ctx)
{
    return { ...stanceRules, ...(ctx?.stanceRules || ctx?.registries?.balance?.stanceRules || {}) };
}

// Shared by execution and read-only move cards; authored pressure always wins.
export function enemySmashFallbackPoise(
    move,
    profile,
    ctx,
)
{
    if (
        ctx?.combatExpansionVersion !== 2 || profile?.maneuver !== 'smash'
        || !(move.damage != null || move.effects?.some(effect => effect.op === 'damage'))
        || move.effects?.some(effect => effect.op === 'poiseDamage')
    )
    {
        return null;
    }
    return stanceRulesFor(ctx).fallbackPoise;
}

// Counter execution and catalogs must agree on authored lanes and fallback.
export function enemyCounterPoiseDamage(
    move,
    profile,
    ctx,
)
{
    if (ctx?.combatExpansionVersion !== 2)
    {
        return move.counterPoiseDamage || 0;
    }
    const authored = profile?.counterPayload?.poise ?? move.counterPoiseDamage ?? 0;
    return authored > 0 || move.effects?.some(effect => effect.op === 'poiseDamage')
        ? authored
        : stanceRulesFor(ctx).fallbackPoise;
}
/** The maneuver a carrier is priced and recorded as: the mirrored basic's when it mirrors one, else its combat profile's. One source for stance, hit preview, live hit and mitigation. */
export function effectiveManeuver(carrier)
{
    return mirroredManeuver(carrier) ?? carrier?.combatProfile?.maneuver;
}
// The combat profile a carrier is read through (its own, or the one its tags and effects derive).
function profileOf(carrier)
{
    const tags = carrier.cardTags ?? carrier.tags;
    const normalized = tags
        ? {
            ...carrier,
            cardTags: tags.map(tag =>
                typeof tag === 'string'
                    ? tag
                    : tag.id
            ),
        }
        : carrier;
    return carrier.combatProfile || (carrier.camp
        ? carrier
        : combatProfileFor(normalized));
}
const SPELL_CAMPS = [
    'spell',
    'spells',
    'magic',
    'magical',
];
const campOf = profile =>
    SPELL_CAMPS.includes(profile.camp)
        ? 'spell'
        : 'physical';
// Under the triangle every carrier plays one of its stances; the camp and range read as before.
function triangleStanceOf(
    carrier,
    profile,
    subject,
)
{
    return {
        maneuver: configuredStance(carrier, subject),
        camp: campOf(profile),
        range: profile.range || 'melee',
        ...(profile.school
            ? { school: profile.school }
            : {}),
    };
}
/** The stance a carrier enters; `subject` (the fight) lets stances.ruleset triangle resolve it. */
export function stanceOf(
    carrier,
    entity = null,
    subject = null,
)
{
    if (!carrier)
    {
        return null;
    }
    const profile = profileOf(carrier);
    if (profile.stanceTrigger === false)
    {
        return null;
    }
    if (TriangleRules(subject))
    {
        return triangleStanceOf(
            carrier,
            profile,
            subject,
        );
    }
    const preparation = cardPreparationCategory(carrier);
    if (!preparation && !profile.maneuver)
    {
        return null;
    }
    const camp = campOf(profile);
    // A Spell that mirrors a basic card (owner 2026-10-18) takes that basic's stance type; it stays a Spell.
    const mirrored = camp === 'spell'
        && (MIRRORED_TYPES.has(profile.mirrors)
            || profile.mirrored === true && MIRRORED_TYPES.has(profile.maneuver));
    let maneuver = mirrored
        ? (profile.mirrors || profile.maneuver)
        : preparation
        ? 'casting'
        : carrier.stanceTrigger?.stance || profile.stanceTrigger?.stance || profile.maneuver;
    if (maneuver === 'defense' || maneuver === 'block')
    {
        maneuver = 'defend';
    }
    if (maneuver === 'spell' || maneuver === 'cast' || maneuver === 'prepared')
    {
        maneuver = 'casting';
    }
    // Owner 2026-11-01: "All the evade stance cards were acting as defend cards so just migrate them all as defend cards".
    // There is no Evade stance: an Evade card (or a legacy 'evade' maneuver) is a Defend-stance card that keeps its
    // Evade stacks; a Counter card that carries an evade profile stays in Counter stance.
    if (maneuver === 'evade')
    {
        maneuver = profile.maneuver === 'counter'
            ? 'counter'
            : 'defend';
    }
    if (
        camp === 'spell' && !mirrored && !['defend', 'counter'].includes(maneuver)
        && (profile.range || (profile.projectile || maneuver === 'ranged'
            ? 'ranged'
            : 'melee'))
            !== 'melee'
    )
    {
        maneuver = 'casting';
    }
    if (maneuver === 'ranged')
    {
        maneuver = 'attack';
    }
    return {
        maneuver,
        camp,
        ...(mirrored
            ? { mirrored: true }
            : {}),
        range: profile.range || 'melee',
        ...(profile.school
            ? { school: profile.school }
            : {}),
    };
}
export function sameStance(entity, carrier)
{
    const active = stanceOf(entity?.combatStance), next = stanceOf(carrier, entity);
    return !!next
        && [...(entity?.concurrentStances || []), active].some(row =>
            row && row.maneuver === next.maneuver && row.camp === next.camp
        );
}
// Owner 2026-11-01 ("Any defensive card"; narrowed: "To be clear just for defense stance"): for the Core 2 Adept
// same-stance cut, while the actor is already in Defend stance (either camp) every defensive card (Defend, Counter,
// Evade cards are Defend cards since the 2026-11-01 ruling) takes the cut. Counter stance does not extend it; it keeps the exact match.
const DEFENSIVE_FAMILY = ['defend', 'counter'];
export function defensiveFamily(entity, carrier)
{
    const next = stanceOf(carrier, entity);
    if (!next || !DEFENSIVE_FAMILY.includes(next.maneuver))
    {
        return false;
    }
    return [...(entity?.concurrentStances || []), entity?.combatStance].some(row =>
        (row
            ? stanceOf(row)
            : null)?.maneuver === 'defend'
    );
}
function hasAdept(
    ctx,
    entity,
    tag,
)
{
    if (entity?.kind === 'enemy' || entity?.classUnequipped)
    {
        return false;
    }
    const character = gameContent(ctx, 'characters')?.find(row => row.id === entity?.classId);
    return !!character && characterTags(character).includes(tag);
}
function adeptMinimum(
    ctx,
    carrier,
    ownTurnMinimum,
)
{
    const tags = carrier?.cardTags || carrier?.tags || [];
    return ctx.phase === 'enemy'
            && tags.some(tag =>
                (typeof tag === 'string'
                    ? tag
                    : tag?.id) === 'trait:reaction'
            )
        ? 0
        : ownTurnMinimum;
}
function isCounterReaction(
    ctx,
    entity,
    carrier,
)
{
    if (
        ctx.phase !== 'enemy' || entity?.kind === 'enemy'
        || entity?.combatStance?.maneuver !== 'counter'
    )
    {
        return false;
    }
    const tags = (carrier?.cardTags || carrier?.tags || []).map(tag =>
        typeof tag === 'string'
            ? tag
            : tag?.id
    );
    return tags.includes('trait:reaction')
        && (tags.includes('maneuver:counter') || carrier?.combatProfile?.maneuver === 'counter');
}
// New fights use class-entitled resource lanes; existing active fights retain their accepted pricing.
export function stanceStaminaCost(
    base,
    entity,
    carrier,
    ctx = null,
    mpBase = 0,
)
{
    if (ctx?.combatExpansionVersion !== 2)
    {
        return base;
    }
    // Every cut below rests on the stance already held;
    // stances.sameStanceDiscount false removes them all.
    if (!SameStanceDiscountEnabled(ctx))
    {
        return base;
    }
    const same = sameStance(entity, carrier);
    // The defensive family reaches only the Core 2 Adept cut below; every other path still needs an exact match.
    if (
        !same
        && !(fixCoreEnabled(ctx) && core2ActionPolicyEnabled(ctx) && entity?.kind !== 'enemy'
            && defensiveFamily(entity, carrier))
    )
    {
        return base;
    }
    if (fixCoreEnabled(ctx))
    {
        // Authored enemy plans budget moves through their existing one-lane rule.
        // The player's hand-card reaction restriction must not reprice that plan.
        if (entity?.kind === 'enemy')
        {
            if (!(base > 0) || mpBase > 0)
            {
                return base;
            }
            const cfg = fixCoreRules(
                ctx,
                entity,
                carrier,
            ).stance;
            return Math.max(cfg.minimumCost, base - cfg.discount);
        }
        if (core2ActionPolicyEnabled(ctx))
        {
            // Owner 2026-10-31 (SPEC §17): a Counter reaction played from Counter stance on the enemy's turn costs one less SP
            // (never below 0) whether or not the class is an Adept; every other card keeps the Adept gate below.
            if (
                same && isCounterReaction(
                    ctx,
                    entity,
                    carrier,
                ) && base > 0
                && carrier?.cost !== 'X'
            )
            {
                return Math.max(
                    0,
                    base
                        - fixCoreReactionRules(fixCoreRules(
                            ctx,
                            entity,
                            carrier,
                        )).handCostDiscount,
                );
            }
            if (
                !(base > 0) || carrier?.cost === 'X' || isSpellCard(carrier)
                || !hasAdept(
                    ctx,
                    entity,
                    'training.basic',
                )
            )
            {
                return base;
            }
            const cfg = fixCoreRules(
                ctx,
                entity,
                carrier,
            ).stance;
            // Owner 2026-11-23: the Martial Adept SP cut is max(SP - 1, 1) on the player's turn and max(SP - 1, 0) only for a
            // reaction played on the enemy's turn. stance.playerMinimumCost (0) is the Mana lane's floor, not this one.
            return Math.max(
                adeptMinimum(
                    ctx,
                    carrier,
                    cfg.minimumCost,
                ),
                base - cfg.discount,
            );
        }
        if (!same)
        {
            return base;
        }
        const tags = carrier?.cardTags || carrier?.tags || [];
        if (
            !(base > 0) || carrier?.cost === 'X' || ctx.phase !== 'enemy'
            || !tags.some(tag =>
                (typeof tag === 'string'
                    ? tag
                    : tag?.id) === 'trait:reaction'
            )
        )
        {
            return base;
        }
        return Math.max(
            0,
            base - fixCoreReactionRules(fixCoreRules(
                ctx,
                entity,
                carrier,
            )).handCostDiscount,
        );
    }
    if (!same)
    {
        return base;
    }
    const cfg = stanceRulesFor(ctx), magical = stanceOf(carrier).camp === 'spell';
    return Math.max(
        magical
            ? cfg.magicalMinimumSp
            : cfg.physicalMinimumSp,
        base - cfg.sameStanceDiscount,
    );
}
/**
 * What the item properties' +n STR / DEX / INT while in a stance add to channel `id` (owner, 2026-11-18): the grant goes onto the entity's
 * live attribute and the channel is priced twice, with and without it, so max(INT, WIS) moves only when the granted attribute leads.
 * Fight-local: the entity's attributes are read, never written. 0 without grants, attributes or registries (a preview).
 */
function stanceAttributeBonus(
    ctx,
    entity,
    maneuver,
    id,
    carrier,
)
{
    const grants = entity?.itemProps?.stanceAttribute?.[maneuver];
    if (!grants || !entity.attributes || !ctx?.registries)
    {
        return 0;
    }
    const boosted = { ...entity.attributes };
    for (const [attribute, n] of Object.entries(grants))
    {
        boosted[attribute] = Math.max(0, (Number(boosted[attribute]) || 0) + n);
    }
    const row = entity.finesseView && id === 'ar'
        ? 'dr'
        : id; // a finesse hit's Attack rating is the DEX-driven row (finesseRatingView)
    return ChannelRowValue(
        ctx,
        entity,
        row,
        boosted,
        carrier,
    )
        - ChannelRowValue(
            ctx,
            entity,
            row,
            entity.attributes,
            carrier,
        );
}
export function stanceRatingBonus(
    ctx,
    entity,
    id,
    carrier = null,
)
{
    if (ctx?.combatExpansionVersion !== 2)
    {
        return 0;
    }
    const stance = stanceOf(entity?.combatStance);
    if (!stance)
    {
        return 0;
    }
    const cfg = stanceRulesFor(ctx),
        offensive = [
            'attack',
            'smash',
            'sweep',
            'counter',
            'casting',
        ].includes(stance.maneuver);
    const defensive = ['defend', 'counter'].includes(stance.maneuver);
    const offensiveId = stance.maneuver === 'casting' || stance.mirrored
            || (stance.maneuver === 'counter' && stance.camp === 'spell')
        ? 'pr'
        : 'ar';
    return (entity?.itemProps?.stanceRating?.[stance.maneuver]?.[id] || 0)
        + stanceAttributeBonus(
            ctx,
            entity,
            stance.maneuver,
            id,
            carrier,
        )
        + (offensive && id === offensiveId
            ? cfg.offensiveRating
            : 0)
        + (defensive && id === (stance.camp === 'spell'
                ? 'ward'
                : 'dr')
            ? cfg.defensiveRating
            : 0);
}
export function stanceEntryBonuses(carrier, ctx = null)
{
    const stance = stanceOf(carrier);
    if (!stance)
    {
        return {
            precision: 0,
            evade: 0,
            block: 0,
            barrier: 0,
        };
    }
    const cfg = stanceRulesFor(ctx),
        offensive = [
            'attack',
            'smash',
            'sweep',
            'counter',
            'casting',
        ].includes(stance.maneuver);
    const defensive = ['defend', 'counter'].includes(stance.maneuver);
    const amount = defensive
        ? cfg.entryProtection
        : 0;
    const share = cfg.schoolBlockShares?.[stance.school] ?? cfg.spellBlockShare;
    const block = stance.camp === 'spell'
        ? (fixCoreEnabled(ctx)
            ? Math.floor(amount * share)
            : Math.round(amount * share))
        : amount;
    const profile = profileOf(carrier);
    const auxiliaryEvade = profile.evade && profile.evadeEligible !== false
        && (!profile.evade.whileStatus || profile.evadeEligible === true);
    // A card authored with stanceTrigger.stance 'evade' (the Core Evade cards) carries the Evade tag: it stands in Defend
    // stance (stanceOf) and keeps the Evade entry grant. The authored key names the tag, not a stance.
    const evadeTagged = carrier.stanceTrigger?.stance === 'evade'
        || profile.stanceTrigger?.stance === 'evade' || profile.maneuver === 'evade';
    // Core 2 reads the entry grant from its own rules (the Evade card's evadeStackBase: 3, or a resumed fight's snapshot value);
    // the global stanceRules.evadeStacks stays 1 for the non-Core expanded path.
    // Owner, 2026-11-14: with the hit roll off Precision does nothing, so entering an offensive stance grants none (a fight with the roll on keeps it).
    const precisionGranted = offensive
        && !(fixCoreEnabled(ctx) && FixCoreHitRollOff(fixCoreRules(ctx)));
    return {
        precision: precisionGranted
            ? cfg.offensivePrecision
            : 0,
        evade: auxiliaryEvade || evadeTagged
            ? (fixCoreEnabled(ctx)
                ? fixCoreRules(ctx).accuracy.evadeStackBase
                : cfg.evadeStacks)
            : 0,
        block,
        barrier: amount - block,
    };
}

// Successive Spells cut each other's Mana: a mirrored cantrip plays in its basic's stance but is still a
// Spell, so a Spell after it (or it after a Spell) takes the same-stance Mana discount.
export function spellChain(entity, carrier)
{
    const next = stanceOf(carrier, entity);
    return !!next && next.camp === 'spell'
        && [...(entity?.concurrentStances || []), stanceOf(entity?.combatStance)].some(row =>
            row && row.camp === 'spell' && (row.mirrored || next.mirrored)
        );
}
export function stanceManaCost(
    base,
    entity,
    carrier,
    ctx,
)
{
    if (!fixCoreEnabled(ctx) || !(base > 0))
    {
        return base;
    }
    if (!SameStanceDiscountEnabled(ctx))
    {
        return base;
    }
    if (core2ActionPolicyEnabled(ctx) && entity?.kind !== 'enemy')
    {
        const graduate = isSpellCard(carrier) && hasAdept(
            ctx,
            entity,
            'training.graduate',
        );
        const adept = graduate && (sameStance(entity, carrier) || defensiveFamily(entity, carrier));
        if (!adept && !spellChain(entity, carrier))
        {
            return base;
        }
        const cfg = fixCoreRules(
            ctx,
            entity,
            carrier,
        ).stance;
        // Owner rulings 2026-11-22: no card has a minimum, so every player-turn stance cut (Adept, successive Spell) may reach 0 (stance.playerMinimumCost);
        // stance.minimumCost keeps pricing enemy plans and fights saved without the key.
        return Math.max(
            adeptMinimum(
                ctx,
                carrier,
                cfg.playerMinimumCost ?? cfg.minimumCost,
            ),
            base - cfg.discount,
        );
    }
    if (!(sameStance(entity, carrier) || spellChain(entity, carrier)))
    {
        return base;
    }
    const cfg = fixCoreRules(
        ctx,
        entity,
        carrier,
    ).stance;
    return Math.max(cfg.minimumCost, base - cfg.discount);
}
export function stanceEffectiveness(
    ctx,
    source,
    carrier,
)
{
    if (!SameStanceDiscountEnabled(ctx))
    {
        return 1;
    }
    return fixCoreEnabled(ctx) && (carrier?.fixCoreSameStance ?? sameStance(source, carrier))
        ? fixCoreRules(
            ctx,
            source,
            carrier,
        ).stance.effectivenessMultiplier
        : 1;
}
