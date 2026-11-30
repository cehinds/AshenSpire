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

const EXPANSION_VERSION = 2;
const NEUTRAL_MULTIPLIER = 1;
const ENEMY_KIND = 'enemy';
const ENEMY_PHASE = 'enemy';
const VARIABLE_COST = 'X';
const SPELL_CAMP = 'spell';
const PHYSICAL_CAMP = 'physical';
const MELEE_RANGE = 'melee';
const RANGED_RANGE = 'ranged';
const REACTION_TAG = 'trait:reaction';
const COUNTER_TAG = 'maneuver:counter';
const BASIC_TRAINING_TAG = 'training.basic';
const GRADUATE_TRAINING_TAG = 'training.graduate';
const EFFECT_DAMAGE = 'damage';
const EFFECT_POISE_DAMAGE = 'poiseDamage';
const MANEUVER = Object.freeze({
    attack: 'attack',
    smash: 'smash',
    counter: 'counter',
    defend: 'defend',
    casting: 'casting',
    evade: 'evade',
    ranged: 'ranged',
});
const RATING = Object.freeze({
    attack: 'ar',
    power: 'pr',
    defense: 'dr',
    ward: 'ward',
});
const SPELL_CAMPS = [
    'spell',
    'spells',
    'magic',
    'magical',
];
const OFFENSIVE_MANEUVERS = [
    'attack',
    'smash',
    'sweep',
    'counter',
    'casting',
];
// Evade cards are Defend cards; Counter stance keeps its own exact match.
const DEFENSIVE_FAMILY = [
    MANEUVER.defend,
    MANEUVER.counter,
];
// Older authored maneuver words and the stance each one now plays.
const MANEUVER_ALIASES = Object.freeze({
    defense: MANEUVER.defend,
    block: MANEUVER.defend,
    spell: MANEUVER.casting,
    cast: MANEUVER.casting,
    prepared: MANEUVER.casting,
});
const NO_ENTRY_BONUS = Object.freeze({
    precision: 0,
    evade: 0,
    block: 0,
    barrier: 0,
});

function isExpansion(fight)
{
    return fight?.combatExpansionVersion === EXPANSION_VERSION;
}

function tagId(tag)
{
    return typeof tag === 'string'
        ? tag
        : tag?.id;
}

function carrierTags(carrier)
{
    return carrier?.cardTags || carrier?.tags || [];
}

function hasReactionTag(carrier)
{
    return carrierTags(carrier).some(tag => tagId(tag) === REACTION_TAG);
}

function concurrentStances(entity)
{
    return entity?.concurrentStances || [];
}

function hasEffect(move, op)
{
    return move.effects?.some(effect => effect.op === op);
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
    if (carrier.combatProfile)
    {
        return carrier.combatProfile;
    }
    return carrier.camp
        ? carrier
        : combatProfileFor(normalized);
}

function campOf(profile)
{
    return SPELL_CAMPS.includes(profile.camp)
        ? SPELL_CAMP
        : PHYSICAL_CAMP;
}

function schoolOf(profile)
{
    return profile.school
        ? { school: profile.school }
        : {};
}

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
        range: profile.range || MELEE_RANGE,
        ...schoolOf(profile),
    };
}

// A Spell that mirrors a basic card takes that basic's stance type; it stays a Spell.
function isMirrored(profile, camp)
{
    const mirrorsBasic = MIRRORED_TYPES.has(profile.mirrors)
        || profile.mirrored === true && MIRRORED_TYPES.has(profile.maneuver);
    return camp === SPELL_CAMP && mirrorsBasic;
}

function authoredManeuver(
    carrier,
    profile,
    { mirrored, preparation },
)
{
    if (mirrored)
    {
        return profile.mirrors || profile.maneuver;
    }
    if (preparation)
    {
        return MANEUVER.casting;
    }
    return carrier.stanceTrigger?.stance || profile.stanceTrigger?.stance || profile.maneuver;
}

function spellReach(profile, maneuver)
{
    const ranged = profile.projectile || maneuver === MANEUVER.ranged;
    return profile.range || (ranged
        ? RANGED_RANGE
        : MELEE_RANGE);
}

// There is no Evade stance: an Evade card (or a legacy 'evade' maneuver) is a Defend-stance card
// that keeps its Evade stacks; a Counter card that carries an evade profile stays in Counter.
function normalizedManeuver(
    maneuver,
    profile,
    { camp, mirrored },
)
{
    let stance = Object.hasOwn(MANEUVER_ALIASES, maneuver)
        ? MANEUVER_ALIASES[maneuver]
        : maneuver;
    if (stance === MANEUVER.evade)
    {
        stance = profile.maneuver === MANEUVER.counter
            ? MANEUVER.counter
            : MANEUVER.defend;
    }
    const spellAtRange = camp === SPELL_CAMP
        && !mirrored
        && !DEFENSIVE_FAMILY.includes(stance)
        && spellReach(profile, stance) !== MELEE_RANGE;
    if (spellAtRange)
    {
        stance = MANEUVER.casting;
    }
    return stance === MANEUVER.ranged
        ? MANEUVER.attack
        : stance;
}

function hasAdept(play, tag)
{
    const { fight, entity } = play;
    if (entity?.kind === ENEMY_KIND || entity?.classUnequipped)
    {
        return false;
    }
    const character = gameContent(fight, 'characters')?.find(row => row.id === entity?.classId);
    return !!character && characterTags(character).includes(tag);
}

function adeptMinimum(play, ownTurnMinimum)
{
    return play.fight.phase === ENEMY_PHASE && hasReactionTag(play.carrier)
        ? 0
        : ownTurnMinimum;
}

function isCounterReaction({
    fight,
    entity,
    carrier,
})
{
    const inCounterStance = entity?.combatStance?.maneuver === MANEUVER.counter;
    if (fight.phase !== ENEMY_PHASE || entity?.kind === ENEMY_KIND || !inCounterStance)
    {
        return false;
    }
    const tags = carrierTags(carrier).map(tagId);
    const counterCard = tags.includes(COUNTER_TAG)
        || carrier?.combatProfile?.maneuver === MANEUVER.counter;
    return tags.includes(REACTION_TAG) && counterCard;
}

function playRules({
    fight,
    entity,
    carrier,
})
{
    return fixCoreRules(
        fight,
        entity,
        carrier,
    );
}

function reactionDiscounted(base, play)
{
    const discount = fixCoreReactionRules(playRules(play)).handCostDiscount;
    return Math.max(0, base - discount);
}

function stanceCut(
    base,
    stanceConfig,
    minimum,
)
{
    return Math.max(minimum, base - stanceConfig.discount);
}

// Authored enemy plans budget moves through their existing one-lane rule; the player's
// hand-card reaction restriction must not reprice that plan.
function enemyStaminaCost(base, play)
{
    if (!(base > 0) || play.manaBase > 0)
    {
        return base;
    }
    const stanceConfig = playRules(play).stance;
    return stanceCut(
        base,
        stanceConfig,
        stanceConfig.minimumCost,
    );
}

// A Counter reaction played from Counter stance on the enemy's turn costs one less SP (never
// below 0) whether or not the class is an Adept.
function counterReactionCut(base, play)
{
    const priced = base > 0 && play.carrier?.cost !== VARIABLE_COST;
    return play.same && isCounterReaction(play) && priced;
}

// The Martial Adept SP cut floors at 1 on the player's turn and at 0 only for a reaction
// played on the enemy's turn. stance.playerMinimumCost is the Mana lane's floor, not this one.
function core2StaminaCost(base, play)
{
    if (counterReactionCut(base, play))
    {
        return reactionDiscounted(base, play);
    }
    const adeptCard = base > 0
        && play.carrier?.cost !== VARIABLE_COST
        && !isSpellCard(play.carrier)
        && hasAdept(play, BASIC_TRAINING_TAG);
    if (!adeptCard)
    {
        return base;
    }
    const stanceConfig = playRules(play).stance;
    return stanceCut(
        base,
        stanceConfig,
        adeptMinimum(play, stanceConfig.minimumCost),
    );
}

function fixCoreStaminaCost(base, play)
{
    const {
        fight,
        carrier,
        same,
    } = play;
    if (play.entity?.kind === ENEMY_KIND)
    {
        return enemyStaminaCost(base, play);
    }
    if (core2ActionPolicyEnabled(fight))
    {
        return core2StaminaCost(base, play);
    }
    const reactionOnEnemyTurn = fight.phase === ENEMY_PHASE && hasReactionTag(carrier);
    if (!same || !(base > 0) || carrier?.cost === VARIABLE_COST || !reactionOnEnemyTurn)
    {
        return base;
    }
    return reactionDiscounted(base, play);
}

// The defensive family reaches only the Core 2 Adept cut; every other path needs an exact match.
function defensiveFamilyCut({
    fight,
    entity,
    carrier,
})
{
    return fixCoreEnabled(fight)
        && core2ActionPolicyEnabled(fight)
        && entity?.kind !== ENEMY_KIND
        && DefensiveFamily(entity, carrier);
}

function expandedStaminaCost(base, { fight, carrier })
{
    const config = StanceRulesFor(fight);
    const magical = StanceOf(carrier).camp === SPELL_CAMP;
    const minimum = magical
        ? config.magicalMinimumSp
        : config.physicalMinimumSp;
    return Math.max(minimum, base - config.sameStanceDiscount);
}

// What the item properties' +n STR / DEX / INT while in a stance add to rating `ratingId`:
// the live attribute is priced with and without the grant; 0 without grants or registries.
function stanceAttributeBonus(
    fight,
    entity,
    {
        maneuver,
        ratingId,
        carrier,
    },
)
{
    const grants = entity?.itemProps?.stanceAttribute?.[maneuver];
    if (!grants || !entity.attributes || !fight?.registries)
    {
        return 0;
    }
    const boosted = { ...entity.attributes };
    for (const [attribute, amount] of Object.entries(grants))
    {
        boosted[attribute] = Math.max(0, (Number(boosted[attribute]) || 0) + amount);
    }
    // A finesse hit's Attack rating is the DEX-driven row (finesseRatingView).
    const row = entity.finesseView && ratingId === RATING.attack
        ? RATING.defense
        : ratingId;
    const withGrant = ChannelRowValue(
        fight,
        entity,
        row,
        boosted,
        carrier,
    );
    return withGrant - ChannelRowValue(
        fight,
        entity,
        row,
        entity.attributes,
        carrier,
    );
}

function offensiveRatingId(stance)
{
    const spellCounter = stance.maneuver === MANEUVER.counter && stance.camp === SPELL_CAMP;
    return stance.maneuver === MANEUVER.casting || stance.mirrored || spellCounter
        ? RATING.power
        : RATING.attack;
}

function stanceRatingParts(
    fight,
    entity,
    ratingId,
    { stance, carrier },
)
{
    const config = StanceRulesFor(fight);
    const offensive = OFFENSIVE_MANEUVERS.includes(stance.maneuver);
    const defensive = DEFENSIVE_FAMILY.includes(stance.maneuver);
    const defensiveId = stance.camp === SPELL_CAMP
        ? RATING.ward
        : RATING.defense;
    const attributeBonus = stanceAttributeBonus(
        fight,
        entity,
        {
            maneuver: stance.maneuver,
            ratingId,
            carrier,
        },
    );
    return [
        entity?.itemProps?.stanceRating?.[stance.maneuver]?.[ratingId] || 0,
        attributeBonus,
        offensive && ratingId === offensiveRatingId(stance)
            ? config.offensiveRating
            : 0,
        defensive && ratingId === defensiveId
            ? config.defensiveRating
            : 0,
    ];
}

function entryBlock(
    stance,
    amount,
    fight,
)
{
    if (stance.camp !== SPELL_CAMP)
    {
        return amount;
    }
    const config = StanceRulesFor(fight);
    const share = config.schoolBlockShares?.[stance.school] ?? config.spellBlockShare;
    return fixCoreEnabled(fight)
        ? Math.floor(amount * share)
        : Math.round(amount * share);
}

// A card authored with stanceTrigger.stance 'evade' (the Core Evade cards) carries the Evade
// tag: it stands in Defend stance and keeps the Evade entry grant.
function entryEvade(carrier, fight)
{
    const profile = profileOf(carrier);
    const auxiliaryEvade = profile.evade
        && profile.evadeEligible !== false
        && (!profile.evade.whileStatus || profile.evadeEligible === true);
    const evadeTagged = carrier.stanceTrigger?.stance === MANEUVER.evade
        || profile.stanceTrigger?.stance === MANEUVER.evade
        || profile.maneuver === MANEUVER.evade;
    if (!(auxiliaryEvade || evadeTagged))
    {
        return 0;
    }
    // Core 2 reads the entry grant from its own rules; the expanded path reads stanceRules.
    return fixCoreEnabled(fight)
        ? fixCoreRules(fight).accuracy.evadeStackBase
        : StanceRulesFor(fight).evadeStacks;
}

// With the hit roll off Precision does nothing, so entering an offensive stance grants none.
function entryPrecision(stance, fight)
{
    if (!OFFENSIVE_MANEUVERS.includes(stance.maneuver))
    {
        return 0;
    }
    const hitRollOff = fixCoreEnabled(fight) && FixCoreHitRollOff(fixCoreRules(fight));
    return hitRollOff
        ? 0
        : StanceRulesFor(fight).offensivePrecision;
}

// No card has a minimum, so every player-turn stance cut (Adept, successive Spell) may reach 0
// (stance.playerMinimumCost); stance.minimumCost keeps pricing enemy plans and older fights.
function core2ManaCost(base, play)
{
    const { entity, carrier } = play;
    const graduate = isSpellCard(carrier) && hasAdept(play, GRADUATE_TRAINING_TAG);
    const adept = graduate && (SameStance(entity, carrier) || DefensiveFamily(entity, carrier));
    if (!adept && !SpellChain(entity, carrier))
    {
        return base;
    }
    const stanceConfig = playRules(play).stance;
    const ownTurnMinimum = stanceConfig.playerMinimumCost ?? stanceConfig.minimumCost;
    return stanceCut(
        base,
        stanceConfig,
        adeptMinimum(play, ownTurnMinimum),
    );
}

export function StanceRulesFor(fight)
{
    const override = fight?.stanceRules || fight?.registries?.balance?.stanceRules || {};
    return {
        ...stanceRules,
        ...override,
    };
}
export const stanceRulesFor = StanceRulesFor;

// Shared by execution and read-only move cards; authored pressure always wins.
export function EnemySmashFallbackPoise(
    move,
    profile,
    fight,
)
{
    const dealsDamage = move.damage != null || hasEffect(move, EFFECT_DAMAGE);
    if (!isExpansion(fight) || profile?.maneuver !== MANEUVER.smash || !dealsDamage)
    {
        return null;
    }
    if (hasEffect(move, EFFECT_POISE_DAMAGE))
    {
        return null;
    }
    return StanceRulesFor(fight).fallbackPoise;
}
export const enemySmashFallbackPoise = EnemySmashFallbackPoise;

// Counter execution and catalogs must agree on authored lanes and fallback.
export function EnemyCounterPoiseDamage(
    move,
    profile,
    fight,
)
{
    if (!isExpansion(fight))
    {
        return move.counterPoiseDamage || 0;
    }
    const authored = profile?.counterPayload?.poise ?? move.counterPoiseDamage ?? 0;
    return authored > 0 || hasEffect(move, EFFECT_POISE_DAMAGE)
        ? authored
        : StanceRulesFor(fight).fallbackPoise;
}
export const enemyCounterPoiseDamage = EnemyCounterPoiseDamage;

/** The maneuver a carrier is priced and recorded as: the mirrored basic's when it mirrors one,
 * else its combat profile's. One source for stance, hit preview, live hit and mitigation. */
export function EffectiveManeuver(carrier)
{
    return mirroredManeuver(carrier) ?? carrier?.combatProfile?.maneuver;
}
export const effectiveManeuver = EffectiveManeuver;

function classicStanceOf(carrier, profile)
{
    const preparation = cardPreparationCategory(carrier);
    if (!preparation && !profile.maneuver)
    {
        return null;
    }
    const camp = campOf(profile);
    const mirrored = isMirrored(profile, camp);
    const authored = authoredManeuver(
        carrier,
        profile,
        { mirrored, preparation },
    );
    return {
        maneuver: normalizedManeuver(
            authored,
            profile,
            { camp, mirrored },
        ),
        camp,
        ...(mirrored
            ? { mirrored: true }
            : {}),
        range: profile.range || MELEE_RANGE,
        ...schoolOf(profile),
    };
}

/** The stance a carrier enters; `subject` (the fight) lets stances.ruleset triangle resolve it. */
export function StanceOf(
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
    return TriangleRules(subject)
        ? triangleStanceOf(
            carrier,
            profile,
            subject,
        )
        : classicStanceOf(carrier, profile);
}
export const stanceOf = StanceOf;

export function SameStance(entity, carrier)
{
    const active = StanceOf(entity?.combatStance);
    const next = StanceOf(carrier, entity);
    return !!next && [
        ...concurrentStances(entity),
        active,
    ].some(row => row && row.maneuver === next.maneuver && row.camp === next.camp);
}
export const sameStance = SameStance;

// For the Core 2 Adept same-stance cut, while the actor is already in Defend stance (either camp)
// every defensive card (Defend, Counter, Evade) takes the cut. Counter stance does not extend it.
export function DefensiveFamily(entity, carrier)
{
    const next = StanceOf(carrier, entity);
    if (!next || !DEFENSIVE_FAMILY.includes(next.maneuver))
    {
        return false;
    }
    return [
        ...concurrentStances(entity),
        entity?.combatStance,
    ].some(row =>
        (row
            ? StanceOf(row)
            : null)?.maneuver === MANEUVER.defend
    );
}
export const defensiveFamily = DefensiveFamily;

// New fights use class-entitled resource lanes; existing fights retain their accepted pricing.
// Every cut rests on the stance already held; stances.sameStanceDiscount false removes them all.
export function StanceStaminaCost(
    base,
    entity,
    carrier,
    fight = null,
    manaBase = 0,
)
{
    if (!isExpansion(fight) || !SameStanceDiscountEnabled(fight))
    {
        return base;
    }
    const same = SameStance(entity, carrier);
    const play = {
        fight,
        entity,
        carrier,
        same,
        manaBase,
    };
    if (!same && !defensiveFamilyCut(play))
    {
        return base;
    }
    if (fixCoreEnabled(fight))
    {
        return fixCoreStaminaCost(base, play);
    }
    return same
        ? expandedStaminaCost(base, play)
        : base;
}
export const stanceStaminaCost = StanceStaminaCost;

export function StanceRatingBonus(
    fight,
    entity,
    ratingId,
    carrier = null,
)
{
    if (!isExpansion(fight))
    {
        return 0;
    }
    const stance = StanceOf(entity?.combatStance);
    if (!stance)
    {
        return 0;
    }
    const parts = stanceRatingParts(
        fight,
        entity,
        ratingId,
        { stance, carrier },
    );
    return parts.reduce((total, part) => total + part);
}
export const stanceRatingBonus = StanceRatingBonus;

export function StanceEntryBonuses(carrier, fight = null)
{
    const stance = StanceOf(carrier);
    if (!stance)
    {
        return { ...NO_ENTRY_BONUS };
    }
    const defensive = DEFENSIVE_FAMILY.includes(stance.maneuver);
    const amount = defensive
        ? StanceRulesFor(fight).entryProtection
        : 0;
    const block = entryBlock(
        stance,
        amount,
        fight,
    );
    return {
        precision: entryPrecision(stance, fight),
        evade: entryEvade(carrier, fight),
        block,
        barrier: amount - block,
    };
}
export const stanceEntryBonuses = StanceEntryBonuses;

// Successive Spells cut each other's Mana: a mirrored cantrip plays in its basic's stance but is
// still a Spell, so a Spell after it (or it after a Spell) takes the same-stance Mana discount.
export function SpellChain(entity, carrier)
{
    const next = StanceOf(carrier, entity);
    if (!next || next.camp !== SPELL_CAMP)
    {
        return false;
    }
    return [
        ...concurrentStances(entity),
        StanceOf(entity?.combatStance),
    ].some(row => row && row.camp === SPELL_CAMP && (row.mirrored || next.mirrored));
}
export const spellChain = SpellChain;

export function StanceManaCost(
    base,
    entity,
    carrier,
    fight,
)
{
    if (!fixCoreEnabled(fight) || !(base > 0) || !SameStanceDiscountEnabled(fight))
    {
        return base;
    }
    if (core2ActionPolicyEnabled(fight) && entity?.kind !== ENEMY_KIND)
    {
        return core2ManaCost(base, {
            fight,
            entity,
            carrier,
        });
    }
    if (!(SameStance(entity, carrier) || SpellChain(entity, carrier)))
    {
        return base;
    }
    const stanceConfig = fixCoreRules(
        fight,
        entity,
        carrier,
    ).stance;
    return stanceCut(
        base,
        stanceConfig,
        stanceConfig.minimumCost,
    );
}
export const stanceManaCost = StanceManaCost;

export function StanceEffectiveness(
    fight,
    source,
    carrier,
)
{
    if (!SameStanceDiscountEnabled(fight) || !fixCoreEnabled(fight))
    {
        return NEUTRAL_MULTIPLIER;
    }
    const same = carrier?.fixCoreSameStance ?? SameStance(source, carrier);
    return same
        ? fixCoreRules(
            fight,
            source,
            carrier,
        ).stance.effectivenessMultiplier
        : NEUTRAL_MULTIPLIER;
}
export const stanceEffectiveness = StanceEffectiveness;
