import * as Engagement from './combatEngagement.js';
import {
    fixCoreEnabled,
    CounterArmedWhileStacks,
    EnemyCounterBadgeStacks,
    CounterDecayClock,
} from '../model/fixCoreMechanics.js';
import {
    CounterStackRule,
    counterRuleActive,
    counterReturnForReceipt,
    counterReturnSpent,
    paidCounterContact,
} from './counterRule.js';
import { mechanics } from '../framework/data/mechanics.js';
import {
    decayCounterStacks,
    SpendCounterStacks,
    counterStackCount,
    gainCounterStacks,
} from './guardStacks.js';
import { stanceMitigation } from './stanceMitigation.js';
import {
    rememberCombatStance,
    defensiveCombatStance,
    activeCombatStances,
    stanceCapacity,
} from './concurrentStances.js';
import {
    configuredCombat,
    configuredModule,
    setProfileStance,
    armsAsCoreCounter,
    isSpellCounter,
    configuredStance,
} from './gameProfileCombat.js';
import { getCap, removeStatus } from './statuses.js';
import { stanceOf, sameStance, stanceEntryBonuses, stanceRulesFor } from '../model/stanceRules.js';
import { syncWardMaximum } from './combatPools.js';
// Tactical profiles share the ordinary action queue. No card IDs or UI state.
import { combatMatchups, combatExpansionMatchups } from '../content/combatMatchups.js';
import * as Avoidance from './combatAvoidance.js';
import * as Hit from './stanceHit.js';
import { RANGES } from '../model/combatRanges.js';
import { creditKnowledgeBenefit } from './enemyKnowledge.js';
import { enqueueExpandedAction } from './combatExpansionActions.js';
import { breakPersistentWard } from './combatStatusControl.js';
import { counterstrikeAmount, counterstrikePct, stanceManeuverOf } from './combatCardTraitMath.js';
// Actions and Ratings import Matchups too; defer lookups until bundled cycles initialize.
import * as Actions from './actions.js';
import { spendPersistentWard } from './combatStatusControl.js';
import * as Ratings from './combatRatings.js';
import { ResolveProfileContacts } from './profileHitPrevention.js';

// A prevented action is avoided for certain, as previewAvoidance reports it.
const PREVENTED_CHANCE = 100;

/** Caps a Counter Block grant at the amount the defender can still hold. */
export function CounterBlockGrant(
    ctx,
    entity,
    amount,
)
{
    // A Counter's Block is a share of an already side-scaled incoming hit, so blockGainMultiplier does not scale it again (owner, 2026-11-18).
    const cap = getCap(
        ctx,
        entity,
        'blockCap',
    );
    return cap == null
        ? amount
        : Math.max(0, Math.min(amount, cap - (entity.block || 0)));
}

export function matchupRules(ctx)
{
    return ctx?.combatMatchupRules || ctx?.registries?.balance?.combatMatchups || combatMatchups;
}

export function combatProfileOf(carrier)
{
    const profile = carrier?.combatProfile;
    return [
            'physical',
            'spell',
            'spells',
            'magic',
            'magical',
        ].includes(profile?.camp)
        ? profile
        : null;
}

function physicalProjectile(profile)
{
    return profile?.camp === 'physical'
        && (profile.maneuver === 'ranged' || profile.delivery === 'projectile');
}

function isSpell(profile)
{
    return [
        'spell',
        'spells',
        'magic',
        'magical',
    ].includes(profile?.camp);
}

function eventCarrier(source, carrier)
{
    return {
        sourceKind: source?.kind,
        cardId: carrier?.cardId,
        enemyId: source?.enemyId,
        moveId: carrier?.moveId,
        ...(carrier?.combatProfile
            ? { combatProfile: structuredClone(carrier.combatProfile) }
            : {}),
        ...(carrier?.committedInstance
            ? { cardInstance: structuredClone(carrier.committedInstance) }
            : {}),
        ...(Number.isInteger(carrier?.upcastTier)
            ? { upcastTier: carrier.upcastTier }
            : {}),
        cardInstanceId: carrier?.instanceId,
        cardType: carrier?.type,
        cardTags: carrier?.authoredTags || carrier?.tags || [],
        abilityKind: carrier?.abilityKind,
    };
}

function counterEligible(
    ctx,
    target,
    carrier,
    profile,
)
{
    const counter = target?.combatCounter;
    if (!counter || !profile || carrier?.combatReaction || counter.charges <= 0)
    {
        return false;
    }
    if (
        counter.expiresOnTurn != null && Number.isFinite(ctx?.turn)
        && ctx.turn >= counter.expiresOnTurn
    )
    {
        return false;
    }
    const rules = matchupRules(ctx);
    const cfg = rules.counter;
    const mode = counter.mode || 'melee';
    if (profile.maneuver === 'sweep')
    {
        return false;
    }
    if (mode === 'spell' || mode === 'magic')
    {
        return isSpell(profile) || physicalProjectile(profile);
    }
    if (mode === 'ranged')
    {
        return physicalProjectile(profile);
    }
    return MeleeCounterCovers(ctx, profile);
}

/** True when a melee Counter would cover this incoming profile: physical Attack/Smash, not Force/Piercing, not a projectile. */
export function MeleeCounterCovers(ctx, profile)
{
    if (!profile)
    {
        return false;
    }
    const rules = matchupRules(ctx);
    const cfg = rules.counter;
    return profile.camp === 'physical'
        && cfg.meleeIncomingManeuvers.includes(profile.maneuver)
        && !physicalProjectile(profile)
        && !cfg.meleeBypassDamageTypes.includes(
            rules.damageAliases?.[profile.damageType] || profile.damageType,
        );
}

/**
 * Stance breaks (owner, 2026-11-13). A landed Sweep breaks a Counter stance (armed reply cleared); a Smash whose damage is
 * greater than the (non-zero) Block the target held before the hit breaks a Defend stance. The stance becomes Idle (none). Same for
 * players and enemies. `incoming` is the damage that met Block; `blockBefore` is the Block held before this hit.
 * Returns { from, by } or null. A stagger that already replaced the stance is not broken twice.
 */
export function BreakStanceOnHit(
    ctx,
    source,
    target,
    carrier,
    {
        blockBefore = 0,
        incoming = 0,
        silent = false,
    } = {},
)
{
    const profile = combatProfileOf(carrier);
    const stance = target?.combatStance;
    if (!profile || !stance || !(incoming > 0) || !(target.hp > 0))
    {
        return null;
    }
    let from = null;
    if (profile.maneuver === 'sweep' && stance.maneuver === 'counter')
    {
        from = 'counter';
    }
    else if (
        profile.maneuver === 'smash' && stance.maneuver === 'defend' && blockBefore > 0
        && incoming > blockBefore
    )
    {
        from = 'defend';
    }
    if (!from)
    {
        return null;
    }
    if (from === 'counter')
    {
        clearCombatCounter(
            target,
            silent
                ? null
                : ctx,
        );
    }
    const rest = (target.concurrentStances || []).filter(row => row && row.maneuver !== from);
    if (rest.length)
    {
        target.concurrentStances = rest;
    }
    else
    {
        delete target.concurrentStances;
    }
    delete target.combatStance;
    if (silent)
    {
        return { from, by: profile.maneuver };
    }
    const event = {
        targetId: target.id,
        sourceId: source?.id,
        from,
        by: profile.maneuver,
        ...(ctx.playerIdForEntity
            ? { targetPlayerId: ctx.playerIdForEntity(target) }
            : {}),
    };
    if (target.kind === 'enemy')
    {
        target.stanceBrokenFrom = from;
    }
    ctx.emit?.('combatStanceBroken', event);
    return event;
}

export function armCombatCounter(
    ctx,
    entity,
    carrier,
    options = {},
)
{
    const profile = combatProfileOf(carrier);
    if (!entity || !profile)
    {
        return null;
    }
    if (combatExpansionEnabled(ctx))
    {
        return armExpansionCounter(
            ctx,
            entity,
            carrier,
            options,
        );
    }
    const previousCharges = entity.combatCounter?.charges || 0;
    entity.combatCounter = {
        charges: 1,
        mode: options.mode || profile.counterMode || (isSpell(profile)
            ? 'spell'
            : 'melee'),
        damage: Math.max(0, Number(options.damage) || 0),
        poiseDamage: Math.max(0, Number(options.poiseDamage) || 0),
        bonus: Math.max(0, Number(options.bonus) || 0),
        ...(Number.isFinite(ctx?.turn)
            ? { expiresOnTurn: ctx.turn + 1 }
            : {}),
        carrier: structuredClone(carrier),
    };
    ctx.emit?.('combatCounterArmed', {
        ...eventCarrier(entity, carrier),
        ...(ctx.playerIdForEntity
            ? { sourcePlayerId: ctx.playerIdForEntity(entity) }
            : {}),
        sourceId: entity.id,
        mode: entity.combatCounter.mode,
        amount: Math.max(0, 1 - previousCharges),
    });
    return entity.combatCounter;
}

export function clearCombatCounter(entity, ctx = null)
{
    if (!entity)
    {
        return;
    }
    delete entity.combatCounter;
    // An enemy's Counter badge (theme B, 2026-11-17) goes with its Counter (stagger, a re-planned or re-shown intent): only the badge gives an enemy stacks.
    if (entity.kind === 'enemy' && entity.counterStacks > 0)
    {
        if (ctx)
        {
            SpendCounterStacks(
                ctx,
                entity,
                entity.counterStacks,
            );
        }
        else
        {
            delete entity.counterStacks;
        }
    }
    // A triggered reply has spent its charge, but may still be waiting behind
    // the root action's remaining effects. Interruption cancels only that reply.
    for (const action of ctx?.queue || [])
    {
        if (action.source === entity && action.meta?.combatCounterReaction)
        {
            action.meta = { ...action.meta, combatCounterInterrupted: true };
        }
    }
}

/**
 * Technique riders keyed by the carrier's authored card tags (the list
 * `cardTagIs` reads). A frozen table without `tagRiders` simply has none.
 */
export function tagRidersFor(
    cfg,
    carrier,
    ctx = null,
)
{
    const table = cfg?.tagRiders;
    if (!table)
    {
        return [];
    }
    const tags = carrier?.authoredTags || carrier?.tags || [];
    return Object.keys(table).filter(tag =>
        tags.includes(tag) && !(fixCoreEnabled(ctx) && tag === 'precision')
    ).map(tag => table[tag]);
}

/** Damage-type and technique riders of one hit, in resolution order. */
export function hitRiders(
    cfg,
    damageType,
    carrier,
    ctx = null,
)
{
    // A mixed-damage hit carries the rider of every type it deals (owner #23/#24).
    const parts = (carrier?.combatProfile?.damageComponents || []).map(c =>
        cfg?.damageAliases?.[c.type] || c.type
    );
    return [...new Set([damageType, ...parts])].map(type => cfg?.damageRiders?.[type])
        .concat(tagRidersFor(
            cfg,
            carrier,
            ctx,
        )).filter(Boolean);
}

/** The larger guard bypass of the hit's riders; never their sum. */
export function riderGuardBypass(riders)
{
    return Math.max(0, ...riders.map(rider => Number(rider.guardBypass) || 0));
}

/** Pure: both ordinary damage previews and live resolution call this once. */
export function prepareMatchupHit(
    ctx,
    source,
    target,
    carrier,
    computedDamage,
)
{
    if (combatExpansionEnabled(ctx))
    {
        // The central action interpreter normally passes the shared action plan.
        // This pure fallback also supports a single-contact inspection.
        const action = previewTacticalAction(
            ctx,
            source,
            target,
            carrier,
            [{
                amount: computedDamage,
            }],
        );
        return {
            amount: action.amounts[0] || 0,
            profile: combatProfileOf(carrier),
            guardBefore: action.guardBefore,
            smash: action.smash,
            counterEligible: action.counterEligible,
            counter: action.counter,
            guardBypass: action.guardBypass,
        };
    }
    const profile = combatProfileOf(carrier);
    const raw = Math.max(0, Number(computedDamage) || 0);
    const guardBefore = Math.max(0, (target?.block || 0) - (target?.wardBlock || 0));
    const cfg = matchupRules(ctx);
    const smash = !!profile && !carrier?.combatReaction && profile.maneuver === 'smash'
        && guardBefore > 0;
    const counter = raw > 0 && counterEligible(
        ctx,
        target,
        carrier,
        profile,
    );
    const damageType = cfg.damageAliases?.[profile?.damageType] || profile?.damageType;
    const targetKey = ctx.playerIdForEntity?.(target) || target?.id;
    const riderSpent = carrier?.combatRiderTargets?.includes(targetKey);
    const bypass = profile && !carrier?.combatReaction && !riderSpent
        ? riderGuardBypass(hitRiders(
            cfg,
            damageType,
            carrier,
            ctx,
        ))
        : 0;
    const amount = Math.max(
        0,
        Math.floor(
            raw * (smash
                ? cfg.smash.guardedMultiplier
                : 1)
                * (counter
                    ? cfg.counter.incomingMultiplier
                    : 1),
        ),
    );
    return {
        amount,
        profile,
        guardBefore,
        smash,
        counterEligible: counter,
        counter: counter
            ? structuredClone(target.combatCounter)
            : null,
        guardBypass: counter && [
                'ranged',
                'spell',
                'magic',
            ].includes(target.combatCounter.mode)
            ? 0
            : Math.min(
                amount,
                guardBefore,
                bypass,
            ),
    };
}

/** Whether the target's armed Counter would answer an attack with this profile now. */
export function liveCounterCovers(
    ctx,
    target,
    profile,
)
{
    if (!profile)
    {
        return false;
    }
    if (combatExpansionEnabled(ctx))
    {
        const counter = preparedCounter(
            ctx,
            target,
            null,
            {},
        );
        return Boolean(counter) && counterCoverageMatches(
            counter.coverage,
            profile,
            'damage',
        );
    }
    return counterEligible(
        ctx,
        target,
        null,
        profile,
    );
}

export function matchupPoiseMultiplier(
    ctx,
    source,
    target,
    carrier,
)
{
    const profile = combatProfileOf(carrier);
    if (
        !profile || carrier?.combatReaction || profile.camp !== 'physical'
        || profile.maneuver !== 'attack'
    )
    {
        return 1;
    }
    const targetProfile = combatExpansionEnabled(ctx)
        ? target?.combatStance
        : target?.intent?.combatProfile || target?.combatProfile;
    if (combatExpansionEnabled(ctx))
    {
        return targetProfile?.maneuver === 'smash' || targetProfile?.maneuver === 'casting'
            ? expansionMatchupRules(ctx).attack.preparedPoiseMultiplier
            : 1;
    }
    const prepared = target?.pendingMove || target?.intent?.delayed || target?.intent?.pending
        || targetProfile?.maneuver === 'smash' || isSpell(targetProfile);
    return prepared
        ? matchupRules(ctx).attack.preparedPoiseMultiplier
        : 1;
}

function seats(
    ctx,
    source,
    target,
)
{
    return ctx.playerIdForEntity
        ? {
            sourcePlayerId: ctx.playerIdForEntity(source),
            targetPlayerId: ctx.playerIdForEntity(target),
        }
        : {};
}

/** Runs only from an executed action; Ward loss cannot spill into Health. */
export function stripCombatWard(
    ctx,
    source,
    target,
    amount,
)
{
    if (!target?.alive)
    {
        return 0;
    }
    if (combatExpansionEnabled(ctx))
    {
        const ward = target.persistentWard;
        if (!ward)
        {
            return 0;
        }
        const stripped = Math.min(Math.max(0, ward.value), Math.max(0, Math.floor(amount)));
        ward.value -= stripped;
        // value and max carry the remaining Ward, so the paced reducers can move the badge as the hit does.
        if (stripped)
        {
            ctx.emit?.('combatWardStripped', {
                ...seats(
                    ctx,
                    source,
                    target,
                ),
                sourceId: source?.id,
                sourceKind: source?.kind,
                targetId: target.id,
                amount: stripped,
                value: ward.value,
                max: ward.max,
            });
        }
        if (stripped && ward.value === 0)
        {
            breakPersistentWard(
                ctx,
                target,
                { sourceId: source?.id },
            );
        }
        return stripped;
    }
    let remaining = Math.max(0, Math.floor(amount));
    const ward = Math.max(0, Math.min(target.block || 0, target.wardBlock || 0));
    const blockLoss = Math.min(ward, remaining);
    if (blockLoss > 0)
    {
        target.block -= blockLoss;
        target.wardBlock = ward - blockLoss;
        remaining -= blockLoss;
    }
    const guardLoss = Math.min(Math.max(0, target.wardGuard || 0), remaining);
    if (guardLoss > 0)
    {
        target.wardGuard -= guardLoss;
    }
    const stripped = blockLoss + guardLoss;
    if (stripped)
    {
        ctx.emit?.('combatWardStripped', {
            ...seats(
                ctx,
                source,
                target,
            ),
            sourceId: source?.id,
            sourceKind: source?.kind,
            targetId: target.id,
            amount: stripped,
        });
    }
    return stripped;
}

export function completeMatchupHit(
    ctx,
    source,
    target,
    carrier,
    receipt,
    {
        blocked = 0,
        hpLoss = 0,
        applySmashBreakPoise = null,
    } = {},
)
{
    // Version 2 finalizes the complete action through completeTacticalAction.
    if (combatExpansionEnabled(ctx))
    {
        return;
    }
    if (!receipt.profile || carrier?.combatReaction)
    {
        return;
    }
    const cfg = matchupRules(ctx);
    if (
        receipt.smash && receipt.guardBefore > 0
        && (target.block || 0) - (target.wardBlock || 0) <= 0
    )
    {
        const amount = Math.max(
            0,
            receipt.profile.breakPoiseBonus ?? cfg.smash.guardBreakPoiseBonus,
        );
        // The same hit's Guard-break consequence precedes its retaliation. Resolve
        // through the ordinary Poise implementation so a real stagger can clear
        // Counter before either its queued damage or synchronous Ward reply starts.
        // The break is reported even with no bonus, and even when this hit killed
        // the target: Guard broke all the same. A dead target takes no bonus Poise.
        ctx.emit?.('combatGuardBroken', {
            ...seats(
                ctx,
                source,
                target,
            ),
            targetId: target.id,
            sourceId: source?.id,
            poise: amount,
        });
        if (
            amount && target.alive && receipt.counterEligible
            && typeof applySmashBreakPoise === 'function'
        )
        {
            applySmashBreakPoise(amount);
        }
        else if (amount && target.alive)
        {
            ctx.enqueue({
                effect: {
                    op: 'poiseDamage',
                    amount,
                },
                source,
                owner: source,
                target,
                card: {
                    ...carrier,
                    combatReaction: true,
                },
                meta: {
                    combatSmashBreak: true,
                },
            });
        }
    }
    if (receipt.counterEligible && target?.combatCounter?.charges > 0)
    {
        const counter = receipt.counter;
        delete target.combatCounter;
        ctx.emit?.('combatCounterConsumed', {
            ...eventCarrier(target, counter.carrier),
            ...seats(
                ctx,
                target,
                source,
            ),
            sourceId: target.id,
            targetId: source?.id,
            fullyBlocked: hpLoss === 0 && blocked >= receipt.amount,
        });
        if (
            receipt.amount > 0 && hpLoss === 0 && blocked >= receipt.amount && target.alive
            && source?.alive
        )
        {
            const amount = Math.floor(counter.damage * cfg.counter.retaliationMultiplier)
                + cfg.counter.retaliationFlat + counter.bonus;
            const poise = counter.poiseDamage > 0
                ? Math.floor(counter.poiseDamage * cfg.counter.poiseMultiplier)
                : 0;
            const wardOnly = ['spell', 'magic'].includes(counter.mode) && !isSpell(receipt.profile);
            ctx.emit?.('combatCounterTriggered', {
                ...eventCarrier(target, counter.carrier),
                ...seats(
                    ctx,
                    target,
                    source,
                ),
                sourceId: target.id,
                targetId: source.id,
                amount,
                poiseDamage: wardOnly
                    ? 0
                    : poise,
                wardOnly,
            });
            if (wardOnly)
            {
                creditKnowledgeBenefit(
                    ctx,
                    target,
                    source,
                    {
                        amount: stripCombatWard(
                            ctx,
                            target,
                            source,
                            amount,
                        ),
                        kind: 'counter',
                        actionSerial: source.knowledgeAction?.serial,
                    },
                );
            }
            else
            {
                const reactionCarrier = {
                    ...counter.carrier,
                    combatReaction: true,
                    skipRatingBonus: true,
                };
                ctx.enqueue({
                    effect: {
                        op: 'damage',
                        amount,
                    },
                    source: target,
                    owner: target,
                    target: source,
                    card: reactionCarrier,
                    meta: {
                        combatCounterReaction: true,
                        enemyKnowledgeActionSerial: source.knowledgeAction?.serial,
                    },
                });
                if (poise > 0)
                {
                    ctx.enqueue({
                        effect: {
                            op: 'poiseDamage',
                            amount: poise,
                        },
                        source: target,
                        owner: target,
                        target: source,
                        card: reactionCarrier,
                        meta: {
                            combatCounterReaction: true,
                            enemyKnowledgeActionSerial: source.knowledgeAction?.serial,
                        },
                    });
                }
            }
        }
    }
}

/** Once per action and target. Reactions never generate another rider chain. */
export function matchupRiderEffects(
    ctx,
    source,
    target,
    carrier,
    { amount = 0, hpLoss = 0 } = {},
)
{
    const profile = combatProfileOf(carrier);
    if (!profile || carrier?.combatReaction || !(amount > 0) || !target)
    {
        return [];
    }
    const key = ctx.playerIdForEntity?.(target) || target.id;
    const seen = carrier.combatRiderTargets;
    if (seen?.includes(key))
    {
        return [];
    }
    const cfg = combatExpansionEnabled(ctx)
        ? expansionMatchupRules(ctx)
        : matchupRules(ctx);
    const type = cfg.damageAliases?.[profile.damageType] || profile.damageType;
    // The damage-type rider and any technique (tag) riders share one budget.
    const riders = hitRiders(
        cfg,
        type,
        carrier,
        ctx,
    ).filter(rider =>
        !(rider.requiresHpLoss && hpLoss <= 0)
        && (target.alive || (rider.cleanse && source?.alive))
    );
    if (!riders.length)
    {
        return [];
    }
    if (seen)
    {
        seen.push(key);
    }
    const effects = [], statuses = new Set();
    for (const rider of riders)
    {
        if (target.alive && rider.poise)
        {
            effects.push({ op: 'poiseDamage', amount: rider.poise });
        }
        if (target.alive && rider.wardDrain)
        {
            stripCombatWard(
                ctx,
                source,
                target,
                rider.wardDrain,
            );
        }
        if (
            target.alive && rider.status && !statuses.has(rider.status)
            && !carrier.appliedStatuses?.includes(rider.status)
            && ctx.registries?.statuses?.has(rider.status)
        )
        {
            statuses.add(rider.status);
            if (combatExpansionEnabled(ctx))
            {
                // A printed Crimson Blight replaces the automatic Necrotic Blight, as the card rider does.
                const printed = carrier.appliedBuildupStatuses || [];
                if (
                    !printed.includes(rider.status)
                    && !(rider.status === 'necroticBlight' && printed.includes('crimsonBlight'))
                )
                {
                    effects.push({
                        op: 'buildup',
                        status: rider.status,
                        amount: rider.pressure,
                        camp: profile.camp,
                        recoveryProfile: rider.recoveryProfile,
                    });
                }
            }
            else
            {
                effects.push({
                    op: 'applyStatus',
                    status: rider.status,
                    stacks: rider.stacks,
                });
            }
        }
        if (rider.cleanse && source?.alive)
        {
            const status = cfg.cleanseStatuses.find(id =>
                source.statuses?.[id] && ctx.registries?.statuses?.has(id)
            );
            if (status)
            {
                effects.push({
                    op: 'removeStatus',
                    target: 'self',
                    status,
                    amount: rider.cleanse,
                });
            }
        }
    }
    return effects;
}

export const combatExpansionEnabled = ctx => ctx?.combatExpansionVersion === 2;
export function expansionMatchupRules(ctx)
{
    return ctx?.combatExpansionRules?.matchups || ctx?.combatExpansionMatchupRules
        || ctx?.registries?.balance?.combatExpansionMatchups || combatExpansionMatchups;
}

const number = value =>
    Number.isFinite(value)
        ? Math.max(0, value)
        : 0;
const hasTrait = (profile, name) =>
    profile?.traits?.includes(name) || profile?.combatTraits?.[name] === true
    || (Array.isArray(profile?.combatTraits) && profile.combatTraits.includes(name))
    || profile?.tags?.includes(`trait:${name}`) || profile?.[name] === true;
const targetKey = (ctx, target) => ctx.playerIdForEntity?.(target) || target?.id;

function normalizedProfile(carrier, contact = {})
{
    const base = combatProfileOf(carrier) || {};
    const profile = { ...base, ...contact };
    profile.camp = isSpell(profile)
        ? 'spell'
        : profile.camp;
    // Compatibility mapping uses existing authored delivery, never card names.
    profile.range ||= profile.delivery === 'projectile' || profile.maneuver === 'ranged'
        ? 'reach'
        : 'melee';
    profile.targeting ||= profile.maneuver === 'sweep'
        ? 'area'
        : 'single';
    if (carrier?.counterReturnAttack)
    {
        profile.counterReturnAttack = true;
    }
    profile.projectile ??= carrier?.attack?.delivery === 'projectile'
        || hasTrait(profile, 'projectile');
    profile.dodgeable ??= carrier?.attack?.dodgeable;
    return profile;
}

function restrictions(
    ctx,
    entity,
    options = {},
)
{
    return options.restrictions || ctx.combatControlRestrictions?.(entity) || {
        counterDisabled: false,
        evadeDisabled: false,
    };
}

// Auto-Counter (owner 2026-10-31, SPEC §17): standing in Counter stance, an enemy hit the stance covers may be answered with no
// card at all for `mechanics.counter.autoCounterStamina` SP. It arms a Counter with base damage 0, so its return is the stacks' share only.
const autoCounterTags = () => mechanics.counter.autoCounterTags;
/** The card-less carrier an auto-Counter arms with (the melee default coverage, no authored payload). */
export const autoCounterCarrier = () => ({
    instanceId: 'autoCounter',
    cardId: 'autoCounter',
    name: 'Counter',
    type: 'skill',
    tags: [...autoCounterTags()],
    cardTags: [...autoCounterTags()],
    autoCounter: true,
    skipRatingBonus: true,
    combatRiderTargets: [],
    combatProfile: {
        camp: 'physical',
        maneuver: 'counter',
        school: null,
        damageType: 'blunt',
        counterMode: 'melee',
        range: 'melee',
        targeting: 'single',
        traits: [],
    },
});
export const autoCounterCost = () => Math.max(0, Math.floor(mechanics.counter.autoCounterStamina));
/** True when `entity` may answer a hit with an auto-Counter right now: Core, Counter stance, nothing armed or spent, SP in hand. */
export function autoCounterAvailable(
    ctx,
    entity,
    unpaid = 0,
    stackedCards = [],
)
{
    if (
        !counterRuleActive(ctx) || !combatExpansionEnabled(ctx) || entity?.kind !== 'player'
        || !entity.alive
    )
    {
        return false;
    }
    if (entity.combatStance?.maneuver !== 'counter' || entity.combatCounter?.charges > 0)
    {
        return false;
    }
    if (counterReturnSpent(entity) || restrictions(ctx, entity).counterDisabled)
    {
        return false;
    }
    // A stacked card that changes stance resolves before the hit lands and would drop the Counter stance, so the arm would be wasted.
    if (
        stackedCards.some(card =>
        {
            const next = stanceOf(card, entity);
            return next && next.maneuver !== 'counter';
        })
    )
    {
        return false;
    }
    // SP already promised to cards stacked this root (they pay when the stack resolves) is not free to spend again.
    return (entity.energy ?? 0) - Math.max(0, unpaid) >= autoCounterCost();
}
/** Pays the auto-Counter's SP (as a card play pays it) and arms it; returns the armed counter. */
export function armAutoCounter(ctx, entity)
{
    const cost = autoCounterCost();
    entity.energy -= cost;
    if (cost > 0)
    {
        entity.counters.staminaSpentThisTurn = (entity.counters.staminaSpentThisTurn || 0) + cost;
        ctx.emit?.('energySpent', { amount: cost });
        ctx.emit?.('staminaSpent', { amount: cost });
    }
    return armCombatCounter(
        ctx,
        entity,
        autoCounterCarrier(),
        {
            payload: {
                hp: 0,
                poise: 0,
                ward: 0,
            },
            mode: 'melee',
        },
    );
}

/** Called only for an accepted play/telegraph; support preserves posture. */
export function setCombatStance(
    ctx,
    entity,
    carrier,
)
{
    if (fixCoreEnabled(ctx) && carrier && carrier.fixCoreSameStance === undefined)
    {
        carrier.fixCoreSameStance = sameStance(entity, carrier);
    }
    if (configuredCombat(ctx))
    {
        setProfileStance(
            ctx,
            entity,
            carrier,
        );
        return entity?.combatStance;
    }
    if (!combatExpansionEnabled(ctx) || !entity)
    {
        return null;
    }
    const profile = normalizedProfile(carrier);
    if ((!profile.maneuver && !profile.mirrors) || profile.stanceTrigger === false)
    {
        return entity.combatStance || null;
    }
    if (profile.evade?.whileStatus)
    {
        profile.evadeEligible = entity.statuses?.[profile.evade.whileStatus]?.stacks > 0;
    }
    const next = stanceOf({ combatProfile: profile }, entity);
    if (!next)
    {
        return entity.combatStance || null;
    }
    const previous = entity.combatStance;
    const changed = !sameStance(entity, { combatProfile: profile });
    const provenance = {
        ...(entity.kind === 'enemy'
            ? { preparing: true }
            : {}),
        triggeredBy: {
            kind: 'stance',
            id: entity.kind === 'enemy'
                ? 'combatStance'
                : next.maneuver,
            ownerId: entity.id,
        },
    };
    // A fresh non-Counter card cannot retain an older hybrid Counter just because both are Evade.
    if (!changed && profile.maneuver !== 'counter' && stanceCapacity(ctx, entity) <= 1)
    {
        clearCombatCounter(entity, ctx);
    }
    // Range and school track the accepted card even when the stance identity stays the same.
    const expiry = entity.combatStance?.expiresOnOwnerCycle;
    entity.combatStance = {
        ...next,
        ...(changed && Number.isInteger(profile.stanceExpiry)
            ? { expiresOnOwnerCycle: (entity.combatOwnerCycle || 0) + profile.stanceExpiry }
            : !changed && expiry != null
            ? { expiresOnOwnerCycle: expiry }
            : {}),
    };
    rememberCombatStance(
        ctx,
        entity,
        previous,
    );
    if (changed)
    {
        if (stanceCapacity(ctx, entity) <= 1)
        {
            clearCombatCounter(entity, ctx);
        }
        syncWardMaximum(ctx, entity);
        const grants = carrier?.registryStanceEntry
            ? {
                block: 0,
                barrier: 0,
                precision: 0,
                evade: 0,
            }
            : stanceEntryBonuses({ combatProfile: profile }, ctx);
        if (grants.evade > 0 && (profile.evade?.advantage || profile.evade?.disadvantage))
        {
            entity.nextEvadeMode = {
                advantage: !!profile.evade.advantage,
                disadvantage: !!profile.evade.disadvantage,
                ...(profile.evade.whileStatus
                    ? { whileStatus: profile.evade.whileStatus }
                    : {}),
            };
        }
        for (const [op, amount] of [['block', grants.block], ['gainBarrier', grants.barrier]])
        {
            if (amount > 0)
            {
                ctx.enqueue({
                    effect: {
                        op,
                        target: 'self',
                        amount,
                    },
                    source: entity,
                    owner: entity,
                    target: entity,
                    card: {
                        ...carrier,
                        skipRatingBonus: true,
                    },
                    meta: {
                        ...provenance,
                        stanceEntry: true,
                    },
                });
            }
        }
        for (const [status, stacks] of [['precision', grants.precision], ['evade', grants.evade]])
        {
            if (stacks > 0)
            {
                ctx.enqueue({
                    effect: {
                        op: 'applyStatus',
                        target: 'self',
                        status,
                        stacks,
                    },
                    source: entity,
                    owner: entity,
                    target: entity,
                    card: carrier,
                    meta: {
                        ...provenance,
                        stanceEntry: true,
                    },
                });
            }
        }
    }
    // Defense restores on every accepted card, including an unchanged stance. A registry stance entry (an enterStance effect,
    // e.g. Warrior's Vow picking Bulwark) only syncs the stance: it restores nothing the card does not show (Codex on #2843).
    if (next.maneuver === 'defend' && !carrier?.registryStanceEntry)
    {
        const amount = stanceRulesFor(ctx).defenseRestore;
        for (
            const [poolName, overflowOp] of [
                ['persistentPoise', 'block'],
                ['persistentWard', 'gainBarrier'],
            ]
        )
        {
            const pool = entity[poolName];
            const restored = pool
                ? Math.min(amount, Math.max(0, pool.max - pool.value))
                : 0;
            if (pool && restored)
            {
                pool.value += restored;
                delete pool.missing;
                ctx.emit?.(poolName + 'Changed', {
                    targetId: entity.id,
                    value: pool.value,
                    max: pool.max,
                    source: 'stance',
                    ...(ctx.playerIdForEntity
                        ? { targetPlayerId: ctx.playerIdForEntity(entity) }
                        : {}),
                });
            }
            if (amount > restored)
            {
                ctx.enqueue({
                    effect: {
                        op: overflowOp,
                        target: 'self',
                        amount: amount - restored,
                    },
                    source: entity,
                    owner: entity,
                    target: entity,
                    card: {
                        ...carrier,
                        skipRatingBonus: true,
                    },
                    meta: {
                        ...provenance,
                        stanceRestore: true,
                    },
                });
            }
        }
    }
    // Reaction rules version 2: a Defend card with Impact/Flux arms the trait guard (max-merged).
    const trait = ctx.reactionRulesVersion === 2 && profile.maneuver === 'defend'
        ? carrier?.traitValues
        : null;
    if (trait && (trait.impact > 0 || trait.flux > 0))
    {
        const armed = entity.combatTraitGuard || { poise: 0, ward: 0 };
        entity.combatTraitGuard = {
            poise: Math.max(armed.poise, trait.impact || 0),
            ward: Math.max(armed.ward, trait.flux || 0),
        };
    }
    if (changed)
    {
        ctx.emit?.('combatStanceChanged', {
            sourceId: entity.id,
            ...(ctx.playerIdForEntity
                ? { sourcePlayerId: ctx.playerIdForEntity(entity) }
                : {}),
            ...entity.combatStance,
            // An enterStance effect names the play that caused the change, so a reader can tell it from the card's own maneuver.
            ...(carrier?.stanceFromEffect
                ? { cardInstanceId: carrier.instanceId }
                : {}),
        });
    }
    return entity.combatStance;
}

/**
 * The owner's turn start ends an armed Counter, except (owner 2026-11-17, theme B: "Counter follows the normal decay rule") under
 * `counter.armedWhileStacks`, where a Counter whose owner still holds Counter stacks stays armed: the stacks fade by decayPerTurn at each
 * turn start and a covered hit spends them, and the Counter ends with the last one.
 */
export function ExpireCombatCounterAtTurnStart(ctx, entity)
{
    if (!entity)
    {
        return;
    }
    const counter = entity.combatCounter;
    if (
        counter?.charges > 0 && combatExpansionEnabled(ctx) && CounterArmedWhileStacks(ctx)
        && counterStackCount(entity) > 0
    )
    {
        counter.expiresOnOwnerCycle = (entity.combatOwnerCycle || 0) + 1;
        return;
    }
    clearCombatCounter(entity, ctx);
}

/** True when `entity` is an enemy whose Counter shows a Counter badge (theme B, owner 2026-11-17; `counter.enemyBadgeStacks`). */
const EnemyCounterBadgeRule = (ctx, entity) =>
    entity?.kind === 'enemy' && EnemyCounterBadgeStacks(ctx) > 0;

/**
 * An enemy Counter move shows a Counter badge (theme B, owner 2026-11-17): arming it sets enemyBadgeStacks Counter stacks, which fade by
 * decayPerTurn at the enemy's turn start (startTacticalTurn) and lose 1 each time the Counter is used (SpendEnemyCounterBadge). The badge
 * never scales the enemy's return (CounterReturnStacks) and goes when the Counter is cleared (clearCombatCounter). A fight saved without the key shows no badge.
 */
export function GrantEnemyCounterBadge(ctx, enemy)
{
    // Set, never added: showing the same Counter intent again (a re-shown or re-primed move) leaves the badge at enemyBadgeStacks.
    if (EnemyCounterBadgeRule(ctx, enemy) && enemy.combatCounter?.charges > 0)
    {
        gainCounterStacks(
            ctx,
            enemy,
            Math.max(0, EnemyCounterBadgeStacks(ctx) - counterStackCount(enemy)),
        );
    }
}

/** One use of an enemy's charged Counter takes 1 from its Counter badge. */
function SpendEnemyCounterBadge(ctx, target)
{
    if (EnemyCounterBadgeRule(ctx, target))
    {
        SpendCounterStacks(
            ctx,
            target,
            1,
        );
    }
}

/** The Counter stacks that scale a return: an enemy's Counter badge only counts its uses, so it adds nothing to the return. */
const CounterReturnStacks = (ctx, target) =>
    EnemyCounterBadgeRule(ctx, target)
        ? 0
        : target?.counterStacks || 0;

/** The turn owner calls this once; grants are returned for normal DSL gain. */
export function startTacticalTurn(ctx, entity)
{
    if (!combatExpansionEnabled(ctx) || !entity)
    {
        return { block: 0, barrier: 0 };
    }
    entity.combatOwnerCycle = (entity.combatOwnerCycle || 0) + 1;
    // Counter stacks fade by mechanics.counter.decayPerTurn at the owner's turn start (owner 2026-10-31); the Counter then lasts only while stacks remain.
    // The clock is data (counter.decayClock, owner 2026-11-18): Counter stacks fade at the start of the holder's own turn and at no other time.
    if (
        CounterDecayClock(ctx) === 'ownerTurnStart'
        && ((entity.kind === 'player' && fixCoreEnabled(ctx)) || EnemyCounterBadgeRule(ctx, entity))
    )
    {
        decayCounterStacks(ctx, entity);
    }
    ExpireCombatCounterAtTurnStart(ctx, entity);
    delete entity.combatEvade;
    delete entity.combatTraitGuard;
    if (
        entity.combatStance?.expiresOnOwnerCycle != null
        && entity.combatOwnerCycle >= entity.combatStance.expiresOnOwnerCycle
    )
    {
        delete entity.combatStance;
    }
    return { block: 0, barrier: 0 };
}

export function prepareCombatEvade(
    ctx,
    entity,
    config = {},
)
{
    if (!combatExpansionEnabled(ctx) || !entity?.alive)
    {
        return null;
    }
    if (config.whileStatus && !(entity.statuses?.[config.whileStatus]?.stacks > 0))
    {
        return null;
    }
    const previousCharges = entity.combatEvade?.charges || 0;
    entity.combatEvade = {
        charges: Math.max(1, Math.floor(config.charges || 1)),
        bonus: Number(config.bonus) || 0,
        advantage: Boolean(config.advantage),
        disadvantage: Boolean(config.disadvantage),
        ...(config.whileStatus
            ? { whileStatus: config.whileStatus }
            : {}),
        expiresOnOwnerCycle: (entity.combatOwnerCycle || 0) + 1,
    };
    ctx.emit?.('evadeGained', {
        sourceId: entity.id,
        ...(ctx.playerIdForEntity
            ? { sourcePlayerId: ctx.playerIdForEntity(entity) }
            : {}),
        charges: entity.combatEvade.charges,
        amount: Math.max(0, entity.combatEvade.charges - previousCharges),
        // Tells this prepared Evade apart from the foundation's evadeGained (combatRules.js).
        combatEvade: true,
    });
    return entity.combatEvade;
}

function armExpansionCounter(
    ctx,
    entity,
    carrier,
    options,
)
{
    const profile = normalizedProfile(carrier);
    const mode = options.mode || profile.counterMode || (isSpell(profile)
        ? 'spell'
        : 'melee');
    entity.combatPreparationSerial = (entity.combatPreparationSerial || 0) + 1;
    const authored = options.payload || profile.counterPayload;
    const previousCharges = entity.combatCounter?.charges || 0;
    entity.combatCounter = {
        version: 2,
        charges: 1,
        serial: entity.combatPreparationSerial,
        mode,
        coverage: structuredClone(
            options.coverage || profile.counterCoverage
                || expansionMatchupRules(ctx).counter.defaultCoverage[mode],
        ),
        payload: authored
            ? {
                hp: Math.floor(number(authored.hp)),
                poise: Math.floor(number(authored.poise)),
                ward: Math.floor(number(authored.ward)),
                ...(authored.smashPoiseBonus !== undefined
                    ? { smashPoiseBonus: Math.floor(number(authored.smashPoiseBonus)) }
                    : {}),
                ...(authored.hpAgainstNonCaster !== undefined
                    ? { hpAgainstNonCaster: authored.hpAgainstNonCaster }
                    : {}),
                ...(authored.hpBase !== undefined
                    ? {
                        hpBase: Math.floor(number(authored.hpBase)),
                        hpRating: Math.floor(number(authored.hpRating)),
                    }
                    : {}),
                ...(authored.poiseBase !== undefined
                    ? { poiseBase: Math.floor(number(authored.poiseBase)) }
                    : {}),
            }
            : {
                hp: number(options.damage) + number(options.bonus),
                poise: number(options.poiseDamage),
                ward: number(options.wardDamage),
            },
        expiresOnOwnerCycle: (entity.combatOwnerCycle || 0) + 1,
        // The card count at arming: a spell Counter in Core stays armed only while no later card is accepted.
        armedAtCardCount: entity.counters?.cardsPlayedThisCombat ?? 0,
        ...(profile.schoolEffect
            ? { schoolEffect: profile.schoolEffect }
            : {}),
        carrier: structuredClone(carrier),
    };
    ctx.emit?.('combatCounterArmed', {
        ...eventCarrier(entity, carrier),
        ...seats(
            ctx,
            entity,
            null,
        ),
        sourceId: entity.id,
        mode,
        amount:
            (entity.kind === 'player' && fixCoreEnabled(ctx) || EnemyCounterBadgeRule(ctx, entity))
                ? 0
                : Math.max(0, 1 - previousCharges),
    });
    return entity.combatCounter;
}

/** Every declared filter must match; Area is never inferred from target count. */
export function counterCoverageMatches(
    coverage,
    profile,
    effect = 'damage',
)
{
    if (!coverage || !profile)
    {
        return false;
    }
    const filters = [
        ['camps', 'camp'],
        ['schools', 'school'],
        ['ranges', 'range'],
        ['targeting', 'targeting'],
        ['maneuvers', 'maneuver'],
    ];
    for (const [list, key] of filters)
    {
        const values = coverage[list];
        // A Counter return retains its stance for matchup math; its offensive
        // delivery is an Attack for authored incoming-maneuver coverage.
        const value =
            key === 'maneuver' && profile.counterReturnAttack && profile.maneuver === 'counter'
                ? 'attack'
                : profile[key];
        if (values?.length && !values.includes(value))
        {
            return false;
        }
    }
    if (coverage.effects?.length && !coverage.effects.includes(effect))
    {
        return false;
    }
    if (profile.targeting === 'area' && !coverage.targeting?.includes('area'))
    {
        return false;
    }
    if (coverage.requiredTraits?.some(trait => !hasTrait(profile, trait)))
    {
        return false;
    }
    if (coverage.excludedTraits?.some(trait => hasTrait(profile, trait)))
    {
        return false;
    }
    return true;
}

function preparedCounter(
    ctx,
    target,
    carrier,
    options,
)
{
    const counter = target?.combatCounter;
    if (
        !counter?.charges
        || (carrier?.combatReaction && carrier.manualCounterSerial !== counter.serial)
        || restrictions(
            ctx,
            target,
            options,
        ).counterDisabled
    )
    {
        return null;
    }
    const stance = activeCombatStances(ctx, target).some(row => row.maneuver === 'counter')
        ? 'counter'
        : target.combatStance?.maneuver;
    // Core: a spell Counter (owner 2026-10-19) arms while its owner still stands in the stance the card entered (prepared).
    const coreSpell = fixCoreEnabled(ctx) && isSpellCounter(counter.carrier)
        && armsAsCoreCounter(ctx, counter.carrier);
    // Any card accepted after a spell Counter was armed (Spell, Skill, Strike, Evade) disarms it, whatever stance that card leaves.
    if (
        coreSpell
        && (counter.armedAtCardCount ?? 0) !== (target.counters?.cardsPlayedThisCombat ?? 0)
    )
    {
        return null;
    }
    const spellCounter = coreSpell && stance === configuredStance(counter.carrier);
    if (
        !(configuredCombat(ctx) && !configuredModule(ctx, 'stances')) && stance !== 'counter'
        && !spellCounter
    )
    {
        return null;
    }
    if ((target.combatOwnerCycle || 0) >= counter.expiresOnOwnerCycle)
    {
        return null;
    }
    return counter;
}

/** One matchup matrix for HP, Poise and Ward; callers apply it only to landed contacts. */
export function stancePressureMultiplier(
    ctx,
    source,
    target,
    carrier,
    hitReceipt = null,
)
{
    if (!combatExpansionEnabled(ctx))
    {
        return 1;
    }
    const hit = hitReceipt
        || Hit.attackHitPreview(
            ctx,
            source,
            target,
            carrier,
            {
                evadeDisabled: restrictions(
                    ctx,
                    target,
                    {},
                ).evadeDisabled,
            },
        );
    return stanceMultiplier(
        ctx,
        target,
        normalizedProfile(carrier),
        hit,
    );
}
function stanceMultiplier(
    ctx,
    target,
    profile,
    hit,
)
{
    const stance = stanceOf(defensiveCombatStance(
        ctx,
        target,
        { combatProfile: profile },
    ));
    const incoming = profile.maneuver === 'counter'
        ? { maneuver: 'counter' }
        : stanceOf({ combatProfile: profile });
    if (!incoming)
    {
        return 1;
    }
    const cfg = stanceRulesFor(ctx);
    const offense = incoming.maneuver === 'smash'
            && (['defend', 'casting'].includes(stance?.maneuver) || hit?.evadeAttempted)
        ? cfg.smashMultiplier
        : incoming.maneuver === 'counter'
                && (['attack', 'smash'].includes(stance?.maneuver) || hit?.evadeAttempted)
        ? cfg.counterMultiplier
        : incoming.maneuver === 'sweep' && stance?.maneuver === 'counter'
        ? cfg.sweepCounterMultiplier
        : 1;
    return offense * stanceMitigation(
        ctx,
        incoming.maneuver,
        stance?.maneuver,
    ).multiplier;
}

/** Largest-remainder distribution conserves the once-rounded action budget. */
export function allocateTacticalDamage(total, weights)
{
    const sum = weights.reduce((n, weight) => n + number(weight), 0);
    if (!sum)
    {
        return weights.map(() => 0);
    }
    const exact = weights.map(weight => total * number(weight) / sum);
    const parts = exact.map(Math.floor);
    const order = exact.map((value, index) => ({ index, fraction: value - parts[index] }))
        .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
    for (let i = 0; i < total - parts.reduce((n, part) => n + part, 0); i++)
    {
        parts[order[i % order.length].index]++;
    }
    return parts;
}

/** No mutation/RNG. Contacts are complete pre-defense printed damage/effects. */
export function assertSingleActionCamp(carrier, contacts = [])
{
    const camp = combatProfileOf(carrier)?.camp;
    const camps = [...new Set(
        [camp, ...contacts.map(contact => contact.camp)].filter(Boolean)
            .map(value =>
                isSpell({ camp: value })
                    ? 'spell'
                    : value
            ),
    )];
    if (camps.length > 1)
    {
        throw new Error('A combat action cannot mix Martial and Spell camps');
    }
    return camps[0] || null;
}

export function previewTacticalAction(
    ctx,
    source,
    target,
    carrier,
    contacts = [],
    options = {},
)
{
    if (!ctx.rangeState)
    {
        assertSingleActionCamp(carrier, contacts);
    }
    const cfg = expansionMatchupRules(ctx);
    const control = restrictions(
        ctx,
        target,
        options,
    );
    const counter = preparedCounter(
        ctx,
        target,
        carrier,
        options,
    );
    const profiles = contacts.map(contact => normalizedProfile(carrier, contact));
    const covered = profiles.map((profile, index) =>
        counterCoverageMatches(
            counter?.coverage,
            profile,
            profile.effect || 'damage',
        )
        && (profile.effect === 'status'
            ? number(contacts[index].pressure ?? contacts[index].amount) > 0
            : number(contacts[index].amount) > 0)
    );
    const eligible = !!counter && covered.some(Boolean);
    // Configured profiles retain preparation/coverage and action grouping, while
    // their single damage provider owns stance, accuracy, Block and Poise.
    if (configuredCombat(ctx))
    {
        const amounts = contacts.map(contact =>
            contact.effect
                ? 0
                : number(contact.amount)
        );
        const amount = amounts.reduce((sum, value) => sum + value, 0);
        return {
            version: 2,
            targetKey: targetKey(ctx, target),
            profile: normalizedProfile(carrier),
            profiles,
            amount,
            amounts,
            counterEligible: eligible,
            counter: eligible
                ? structuredClone(counter)
                : null,
            covered,
            counterDisabledAtStart: Boolean(control.counterDisabled),
            avoidance: profileAvoidancePreview(
                ctx,
                target,
                carrier,
                amount,
            ),
            hpLoss: 0,
            blocked: 0,
            wardResisted: 0,
            statusAccepted: 0,
            statusResisted: 0,
            // The Block the target held when the action arrived: its Poise riders keep the Defend floor of that Block (theme B, 2026-11-17).
            blockBefore: number(target?.block),
            avoided: false,
            connected: true,
            completed: false,
        };
    }
    const counterAttack = Hit.attackHitPreview(
        ctx,
        source,
        target,
        carrier,
        {
            additionalTargets: options.additionalTargets ?? carrier?.additionalTargets ?? 0,
            evadeDisabled: control.evadeDisabled,
        },
    );
    const multiplier = profiles.map(profile =>
        stanceMultiplier(
            ctx,
            target,
            profile,
            counterAttack,
        )
    );
    const weighted = contacts.map((contact, index) =>
        contact.effect === 'status'
            ? 0
            : number(contact.amount) * multiplier[index]
    );
    const rawTotal = weighted.reduce((n, amount) => n + amount, 0);
    const statusPercent = Array.isArray(options.contactModifiers) && rawTotal > 0
        ? weighted.reduce(
            (
                sum,
                weight,
                index,
            ) => sum + weight * (Number(options.contactModifiers[index]?.percent) || 0),
            0,
        ) / rawTotal
        : Number(options.percent) || 0;
    const stanceAmount = Math.max(0, Math.ceil(rawTotal - 1e-9));
    const knowledgeBonus = Math.max(
        0,
        stanceAmount
            - contacts.reduce(
                (sum, contact) =>
                    sum + (contact.effect === 'status'
                        ? 0
                        : number(contact.amount)),
                0,
            ),
    );
    const amount = Math.max(
        0,
        Math.ceil(stanceAmount * Math.max(0, 1 + statusPercent / 100) - 1e-9),
    );
    const amounts = allocateTacticalDamage(
        amount,
        contacts.map(contact =>
            contact.effect === 'status'
                ? 0
                : number(contact.amount)
        ),
    );
    const profile = normalizedProfile(carrier);
    // Pressure-only Counters still threaten a target. Their Evade DC uses the
    // total return pressure when there is no HP damage, never HP plus pressure.
    const avoidanceAmount = counterAttack && !(amount > 0)
        ? contacts.reduce(
            (sum, contact) =>
                sum + (contact.effect === 'impact'
                    ? number(contact.pressure)
                    : 0),
            0,
        )
        : amount;
    const avoidance = Avoidance.previewAvoidance(
        ctx,
        target,
        profile,
        avoidanceAmount,
        {
            evadeDisabled: control.evadeDisabled,
            evadeBonus: options.evadeBonus || 0,
            hitCheck: Boolean(counterAttack),
        },
    );
    if (counterAttack)
    {
        avoidance.chance = 100 - counterAttack.hitChance
            + counterAttack.hitChance * avoidance.chance / 100;
    }
    const guardBefore = number(target?.block)
        - Math.min(number(target?.block), number(target?.wardBlock));
    const pierce = profiles.some((p, i) =>
        p.camp === 'physical' && amounts[i] > 0
        && (cfg.damageAliases[p.damageType] === 'piercing' || p.damageType === 'piercing')
    );
    // Technique riders (Precision) join Piercing's bypass: the larger, never the sum.
    // The bypass lets that much of the hit past Block, magic part included (Block soaks the whole hit; owner, 2026-10-25).
    const physicalHit = profiles.some((p, i) => p.camp === 'physical' && amounts[i] > 0);
    const bypass = riderGuardBypass([
        ...(pierce && cfg.damageRiders.piercing
            ? [cfg.damageRiders.piercing]
            : []),
        ...(physicalHit
            ? tagRidersFor(
                cfg,
                carrier,
                ctx,
            )
            : []),
    ]);
    // rawAmounts: each contact's damage before the stance multiplier (the figure a stance break compares with Block).
    return {
        version: 2,
        targetKey: targetKey(ctx, target),
        profile,
        profiles,
        amount,
        amounts,
        knowledgeBonus,
        rawAmounts: contacts.map(contact =>
            contact.effect === 'status'
                ? 0
                : number(contact.amount)
        ),
        guardBefore,
        guardBypass: !carrier?.combatReaction
            ? Math.min(
                amount,
                guardBefore,
                bypass,
            )
            : 0,
        smash: profiles.some(p => p.maneuver === 'smash')
            && target?.combatStance?.maneuver === 'defend',
        counterEligible: eligible,
        counter: eligible
            ? structuredClone(counter)
            : null,
        covered,
        counterDisabledAtStart: Boolean(control.counterDisabled),
        avoidance,
        ...(counterAttack
            ? { counterAttack, avoidanceAmount }
            : {}),
        hpLoss: 0,
        blocked: 0,
        wardResisted: 0,
        statusAccepted: 0,
        statusResisted: 0,
        avoided: false,
        connected: false,
        completed: false,
    };
}

/** The preventing status (Invulnerability, Decoy) an action would spend on target, or null. */
export function PreventionFor(
    ctx,
    target,
    carrier,
    amount,
)
{
    const profile = normalizedProfile(carrier);
    return Avoidance.previewAvoidance(
        ctx,
        target,
        profile,
        amount,
    ).prevention;
}

// The preview's avoidance names a prevention but never marks the receipt avoided, because
// beginTacticalAction builds on this receipt and must still spend the stack itself.
function profileAvoidancePreview(
    ctx,
    target,
    carrier,
    amount,
)
{
    const prevention = PreventionFor(
        ctx,
        target,
        carrier,
        amount,
    );
    return prevention
        ? {
            chance: PREVENTED_CHANCE,
            prevention,
        }
        : unpreventedAvoidance();
}

// Profile combat's own avoidance before any stack is spent: the hit roll owns every chance.
function unpreventedAvoidance()
{
    return { chance: 0 };
}

/** Consume preparation once, before a seeded action-wide avoidance decision. */
export function beginTacticalAction(
    ctx,
    source,
    target,
    carrier,
    contacts = [],
    options = {},
)
{
    if (options.receipt?.begun)
    {
        return options.receipt;
    }
    const receipt = previewTacticalAction(
        ctx,
        source,
        target,
        carrier,
        contacts,
        options,
    );
    receipt.begun = true;
    if (configuredCombat(ctx))
    {
        // The previewed prevention is a forecast; ResolveProfileContacts sets it once a stack is spent.
        receipt.avoidance = unpreventedAvoidance();
    }
    // An insight contest replaces the hit roll (SPEC §17 Contests): one seeded contest per target per card play.
    const contest = Hit.rollContestFor(
        ctx,
        source,
        target,
        carrier,
    );
    if (contest)
    {
        receipt.contest = contest;
        receipt.avoided = !contest.passed;
        receipt.connected = contest.passed;
        ctx.emit?.(
            contest.passed
                ? 'contestPassed'
                : 'contestFailed',
            {
                sourceId: source?.id,
                targetId: target?.id,
                cardId: carrier?.cardId,
                ...seats(
                    ctx,
                    source,
                    target,
                ),
                contest,
                contestKind: contest.kind,
                roll: contest.roll,
                total: contest.total,
                dc: contest.dc,
                passed: contest.passed,
            },
        );
        if (receipt.counterEligible && !receipt.avoided && !CounterStackRule(ctx, target))
        {
            target.combatCounter.charges = 0;
            SpendEnemyCounterBadge(ctx, target);
            ctx.emit?.('combatCounterConsumed', {
                ...eventCarrier(target, receipt.counter.carrier),
                ...seats(
                    ctx,
                    target,
                    source,
                ),
                sourceId: target.id,
                targetId: source?.id,
                serial: receipt.counter.serial,
            });
        }
        return receipt;
    }
    if (configuredCombat(ctx))
    {
        ResolveProfileContacts(
            ctx,
            source,
            target,
            carrier,
            contacts,
            receipt,
        );
        if (receipt.counterEligible && !receipt.avoided && !CounterStackRule(ctx, target))
        {
            target.combatCounter.charges = 0;
            SpendEnemyCounterBadge(ctx, target);
            ctx.emit?.('combatCounterConsumed', {
                ...eventCarrier(target, receipt.counter.carrier),
                sourceId: target.id,
                targetId: source?.id,
                serial: receipt.counter.serial,
            });
        }
        return receipt;
    }
    const control = restrictions(
        ctx,
        target,
        options,
    );
    const counterAttack = Hit.resolveAttackHit(
        ctx,
        source,
        target,
        carrier,
        {
            additionalTargets: options.additionalTargets ?? carrier?.additionalTargets ?? 0,
            evadeDisabled: control.evadeDisabled,
            suppressOutcomeEvent: true,
        },
    );
    if (counterAttack)
    {
        receipt.counterAttack = counterAttack;
    }
    receipt.avoidance = counterAttack && !counterAttack.hit
        ? {
            resolved: true,
            avoided: true,
            distance: null,
            evade: null,
            reason: counterAttack.missReason,
            chance: receipt.avoidance.chance,
        }
        : Avoidance.resolveAvoidance(
            ctx,
            source,
            target,
            receipt.profile,
            receipt.avoidanceAmount ?? receipt.amount,
            {
                evadeDisabled: control.evadeDisabled,
                evadeBonus: options.evadeBonus || 0,
                hitCheck: Boolean(counterAttack),
            },
        );
    receipt.avoided = receipt.avoidance.avoided;
    if (receipt.counterEligible && !receipt.avoided && !CounterStackRule(ctx, target))
    {
        target.combatCounter.charges = 0;
        SpendEnemyCounterBadge(ctx, target);
        ctx.emit?.('combatCounterConsumed', {
            ...eventCarrier(target, receipt.counter.carrier),
            ...seats(
                ctx,
                target,
                source,
            ),
            sourceId: target.id,
            targetId: source?.id,
            serial: receipt.counter.serial,
        });
    }

    receipt.connected = !receipt.avoided;
    if (counterAttack)
    {
        const hit = !receipt.avoided;
        const label = hit && counterAttack.evadeActive && !counterAttack.bypass
            ? 'Hit — Evade Failed'
            : hit
            ? 'Hit'
            : 'Missed';
        ctx.emit?.(
            hit
                ? 'attackHit'
                : 'attackMissed',
            {
                sourceId: source?.id,
                targetId: target?.id,
                ...seats(
                    ctx,
                    source,
                    target,
                ),
                ...counterAttack,
                hit,
                label,
            },
        );
    }

    const groundedStatus = ctx.combatExpansionRules?.statuses?.interactions?.grounded || 'grounded';
    if (
        receipt.connected
        && receipt.profiles.some(p => p.school === 'lightning' || p.damageType === 'lightning')
        && !hasTrait(target, 'grounded') && !number(target?.statuses?.[groundedStatus]?.stacks)
    )
    {
        clearCombatCounter(target, ctx);
        receipt.counterBroken = true;
    }
    return receipt;
}

export function recordTacticalContact(receipt, {
    hpLoss = 0,
    blocked = 0,
    wardResisted = 0,
} = {})
{
    receipt.hpLoss += number(hpLoss);
    receipt.blocked += number(blocked);
    receipt.wardResisted += number(wardResisted);
    return receipt;
}

export function recordTacticalStatus(receipt, pressure = {})
{
    const accepted = pressure.accepted
        ?? number(pressure.acceptedBuildup) + number(pressure.activeAdded);
    receipt.statusAccepted += number(accepted);
    receipt.statusResisted += number(pressure.resisted) + number(pressure.wardSpent);
    return receipt;
}

function schoolReturnMultiplier(
    ctx,
    counter,
    incoming,
)
{
    const school = counter.carrier?.combatProfile?.school;
    const cfg = expansionMatchupRules(ctx).counter;
    const match = cfg.schoolMatchups[school];
    if (!match || !counter.schoolEffect)
    {
        return 1;
    }
    const check = (prefix) =>
        match[`${prefix}Schools`]?.includes(incoming.school)
        || match[`${prefix}DamageTypes`]?.includes(incoming.damageType)
        || match[`${prefix}Ranges`]?.includes(incoming.range)
        || match[`${prefix}Targeting`]?.includes(incoming.targeting)
        || match[`${prefix}Traits`]?.some(trait => hasTrait(incoming, trait));
    if (check('weak'))
    {
        return cfg.schoolWeakMultiplier;
    }
    return check('strong')
        ? cfg.schoolStrongMultiplier
        : 1;
}

/**
 * THE ONE SMASH GUARD-BREAK TEST: a Smash that connects and leaves the target
 * with no Block. BLOCK BREAK (combatGuardBroken) and the Block's blockBroken
 * both read it, so the Block break a Smash makes is shown as BLOCK BREAK alone.
 */
export function isSmashGuardBreak(receipt, target)
{
    return !!receipt && receipt.smash === true && (receipt.connected ?? true)
        && number(receipt.guardBefore) > 0 && number(target?.block) <= 0;
}

/** A Smash that breaks the target's last Guard. Reported even when the hit killed the target. */
export function completeGuardBreak(
    ctx,
    source,
    target,
    carrier,
    receipt,
)
{
    if (!isSmashGuardBreak(receipt, target))
    {
        return;
    }
    const amount = carrier?.combatProfile?.breakPoiseBonus
        ?? expansionMatchupRules(ctx).smash.guardBreakPoiseBonus;
    // The break is reported even with no bonus, and even when this hit killed
    // the target: Guard broke all the same. A dead target takes no bonus Poise.
    ctx.emit?.('combatGuardBroken', {
        ...seats(
            ctx,
            source,
            target,
        ),
        targetId: target.id,
        sourceId: source?.id,
        poise: Math.max(0, number(amount)),
    });
    if (amount > 0 && target?.alive)
    {
        ctx.enqueue?.({
            effect: {
                op: 'poiseDamage',
                amount,
            },
            source,
            owner: source,
            target,
            card: {
                ...carrier,
                combatReaction: true,
            },
            meta: {
                combatSmashBreak: true,
            },
        });
    }
}

// Reaction rules version 2: a Defend guard answers the first enemy hit that Block, Barrier or Ward reduced.
function completeTraitGuard(
    ctx,
    source,
    target,
    receipt,
)
{
    const guard = target?.combatTraitGuard;
    if (!guard || ctx.reactionRulesVersion !== 2 || source?.kind !== 'enemy' || receipt.avoided)
    {
        return;
    }
    if (!(receipt.amount > 0) || !(receipt.blocked + receipt.wardResisted > 0))
    {
        return;
    }
    delete target.combatTraitGuard;
    if (!source.alive)
    {
        return;
    }
    if (guard.poise > 0)
    {
        Actions.dealPoiseDamage(
            ctx,
            source,
            guard.poise,
            { cause: 'trait:guard', source: target },
        );
    }
    if (guard.ward > 0)
    {
        spendPersistentWard(
            ctx,
            source,
            guard.ward,
            { sourceId: target.id },
        );
    }
}

/** Root finalizes only after all direct contacts, pressure, and impact. */
export function completeTacticalAction(
    ctx,
    source,
    target,
    carrier,
    receipt,
    options = {},
)
{
    if (!receipt || receipt.completed)
    {
        return [];
    }
    receipt.completed = true;
    completeTraitGuard(
        ctx,
        source,
        target,
        receipt,
    );
    const queue = [];
    let returnCarrier = receipt.counter?.carrier;
    const enqueue = effect =>
    {
        const action = {
            effect,
            source: target,
            owner: target,
            target: source,
            card: {
                ...returnCarrier,
                combatReaction: true,
                skipRatingBonus: true,
                counterReturnAttack: true,
                counterRequiredRange: receipt.profiles.filter((profile, index) =>
                    receipt.covered[index]
                )
                    .reduce(
                        (range, profile) =>
                            RANGES.indexOf(profile.range) > RANGES.indexOf(range)
                                ? profile.range
                                : range,
                        receipt.profile?.range || 'melee',
                    ),
                reactionDepth: Math.max(
                    receipt.counter.carrier.reactionDepth || 0,
                    carrier?.reactionDepth || 0,
                ),
                ...(effect.op === 'wardDamage'
                    ? { combatWardEdgeApplied: true }
                    : {}),
            },
            meta: {
                combatCounterReaction: true,
                enemyKnowledgeActionSerial: source.knowledgeAction?.serial,
            },
        };
        queue.push(action);
        // Returns resolve as one action-wide attack even when optional reactions are off.
    };
    completeGuardBreak(
        ctx,
        source,
        target,
        carrier,
        receipt,
    );
    const counter = receipt.counter;
    // Core 2: a Poise break on the covered hit clears the Counter, but that hit still answers.
    const stillPrepared = counter && (target?.combatCounter?.serial === counter.serial
        || (counterRuleActive(ctx) && target?.combatCounterStaggered === counter.serial));
    if (target && 'combatCounterStaggered' in target)
    {
        delete target.combatCounterStaggered;
    }
    const blocked = restrictions(
        ctx,
        target,
        options,
    ).counterDisabled
        || receipt.counterDisabledAtStart;
    const unreflectable = receipt.profiles.some(p => hasTrait(p, 'unreflectable'));
    // Mitigation may round a positive incoming contact down to zero. Coverage
    // records that original positive damage before defense; it remains a landed,
    // fully resisted attack, unlike a zero-damage author row or an avoided hit.
    const mitigatedContact = receipt.connected
        && receipt.covered.some((covered, index) => covered && !receipt.profiles[index]?.effect);
    const resistedPayload = receipt.amount > 0
        ? receipt.blocked + receipt.wardResisted >= receipt.amount
        : receipt.statusResisted > 0 || mitigatedContact;
    if (
        !stillPrepared || blocked || receipt.avoided || receipt.counterBroken || unreflectable
        || !target?.alive || !source?.alive
        // Core 2 (SPEC §17): a covered hit that lands answers, whatever got through. Legacy needs the hit fully resisted.
        || (!counterRuleActive(ctx)
            && (receipt.hpLoss > 0 || receipt.statusAccepted > 0 || !resistedPayload))
        || (!CounterStackRule(ctx, target) && counterReturnSpent(target)
            && !paidCounterContact(
                ctx,
                carrier,
                counter,
            ))
    )
    {
        return queue;
    }
    const deferredRangeReturn = ctx.rangeState?.policy.enabled === true;
    if (!deferredRangeReturn)
    {
        returnCarrier = Engagement.authorizeCounterRange(
            ctx,
            target,
            source,
            counter.carrier,
            carrier,
        );
        if (!returnCarrier)
        {
            return queue;
        }
        if (!CounterStackRule(ctx, target))
        {
            target.combatCounterReturnedCycle = target.combatOwnerCycle || 0;
        }
    }
    // Reaction rules version 2: Counterstrike scales the authored payload first; SPEC §4.8's return formulas run after.
    const trait = ctx.reactionRulesVersion === 2
        ? counter.carrier?.traitValues || {}
        : {};
    const strike = trait.counterstrike
        ? counterstrikePct(
            ctx,
            'counter',
            stanceManeuverOf(source, receipt.profile?.maneuver),
        )
        : null;
    const scale = value =>
        strike === null
            ? value
            : counterstrikeAmount(value, strike);
    const payload = {
        hp: scale(number(counter.payload.hp)),
        poise: scale(number(counter.payload.poise)),
        ward: scale(number(counter.payload.ward)),
    };
    if (strike !== null && counter.payload.poiseBase !== undefined)
    {
        const base = number(counter.payload.poiseBase);
        payload.poise = scale(base) + Math.max(0, number(counter.payload.poise) - base);
    }
    if (strike !== null && counter.payload.hpBase !== undefined)
    {
        // Scale the authored base, then derive the rating bonus from the scaled base; other bonuses carry over unscaled.
        const base = number(counter.payload.hpBase), rating = number(counter.payload.hpRating);
        const scaledBase = scale(base);
        payload.hp = scaledBase + (rating > 0
            ? Ratings.cardRatingBonus(
                ctx,
                target,
                { ...counter.carrier, ratingId: undefined },
                'damage',
                scaledBase,
            )
            : 0)
            + Math.max(0, number(counter.payload.hp) - base - rating);
    }
    if (
        receipt.profiles.some((profile, index) =>
            receipt.covered[index] && profile.effect !== 'status' && profile.maneuver === 'smash'
        )
    )
    {
        payload.poise += scale(number(counter.payload.smashPoiseBonus));
    }
    if (
        target.statuses?.prone?.stacks > 0
        && receipt.profiles.some((profile, index) =>
            receipt.covered[index] && profile.range === 'melee'
        )
    )
    {
        payload.poise += number(counter.carrier.combatProfile?.pronePoiseBonus);
    }
    // Core 2 (SPEC §17, owner 2026-10-31): the return is the card's authored damage plus the owner's Counter stacks x 10% of
    // the incoming hit (stacks persist across turns; a card-less auto-Counter has base 0), not a fraction of that hit alone.
    let counterBreakdown = null, cardHits = null;
    if (counterRuleActive(ctx))
    {
        const core = counterReturnForReceipt(
            ctx,
            receipt,
            {
                stacks: CounterReturnStacks(ctx, target),
                base: number(counter.payload.hp),
                owner: target,
            },
        );
        // The authored Ward return and Flux are not part of the Core rule (owner 2026-10-19): a spell Counter returns HP and Poise only.
        payload.hp = core.hp;
        payload.poise = core.poise;
        counterBreakdown = {
            counterBase: number(counter.payload.hp) * (core.hits
                ? core.hits.length
                : 1),
            counterStacks: CounterReturnStacks(ctx, target),
            counterIncoming: core.incoming,
            counterStackShare: core.stackShare,
            ...(core.hits
                ? {
                    counterHits: core.hits.map(row => ({
                        incoming: row.incoming,
                        stacksBefore: row.stacksBefore,
                        amount: row.hp,
                        poiseDamage: row.poise,
                    })),
                }
                : {}),
        };
        cardHits = core.hits || null;
        // Card-stack rule (owner 2026-11-15): every answered hit spends consumePerHit stacks; the charge ends with the last stack.
        if (cardHits)
        {
            SpendCounterStacks(
                ctx,
                target,
                core.consumed,
            );
            if (!(target.counterStacks > 0) && target.combatCounter?.serial === counter.serial)
            {
                target.combatCounter.charges = 0;
                ctx.emit?.('combatCounterConsumed', {
                    ...eventCarrier(target, counter.carrier),
                    ...seats(
                        ctx,
                        target,
                        source,
                    ),
                    sourceId: target.id,
                    targetId: source?.id,
                    serial: counter.serial,
                });
            }
        }
        if (isSpellCounter(counter.carrier))
        {
            payload.ward = 0;
        }
    }
    const magical = isSpell(counter.carrier.combatProfile);
    const caster = hasTrait(source, 'caster');
    const coreFixed = counterRuleActive(ctx); // Core 2 fixes the HP and Poise return (SPEC §17): legacy school/Impact/target edges do not rewrite them.
    if (!coreFixed && magical && !caster && counter.payload.hpAgainstNonCaster !== true)
    {
        payload.hp = 0;
    }
    const schoolEffect = counter.schoolEffect;
    const edges = receipt.profiles.filter((profile, index) => receipt.covered[index])
        .map(profile =>
            schoolReturnMultiplier(
                ctx,
                counter,
                profile,
            )
        );
    const schoolEdge = edges.some(edge => edge < 1)
        ? Math.min(...edges)
        : Math.max(1, ...edges);
    if (!coreFixed && schoolEffect && schoolEffect in payload && schoolEffect !== 'ward')
    {
        payload[schoolEffect] = Math.floor(payload[schoolEffect] * schoolEdge);
    }
    // Ward pressure retains fractional carry. A declared school edge replaces
    // Piercing's generic Ward advantage; the same return never multiplies both.
    const pierceWard = magical && counter.carrier.combatProfile?.damageType === 'piercing';
    const wardEdge = schoolEffect === 'ward' && schoolEdge !== 1
        ? schoolEdge
        : pierceWard
        ? 1.25
        : 1;
    payload.ward *= wardEdge;
    // Impact and Flux double the final return, or give N when it has none. A Spell Counter
    // against a physical projectile keeps SPEC §4.8's no-reply-Poise exclusion.
    if (
        !coreFixed && trait.impact > 0
        && !(magical
            && receipt.profiles.some((profile, index) =>
                receipt.covered[index] && physicalProjectile(profile)
            ))
    )
    {
        payload.poise = payload.poise > 0
            ? 2 * payload.poise
            : trait.impact;
    }
    if (!(coreFixed && isSpellCounter(counter.carrier)) && trait.flux > 0)
    {
        payload.ward = payload.ward > 0
            ? 2 * payload.ward
            : trait.flux;
    }
    const event = {
        ...eventCarrier(target, counter.carrier),
        ...seats(
            ctx,
            target,
            source,
        ),
        sourceId: target.id,
        targetId: source.id,
        amount: payload.hp,
        poiseDamage: payload.poise,
        wardDamage: payload.ward,
        wardOnly: magical && payload.hp === 0,
        ...(counterBreakdown || {}),
    };
    if (deferredRangeReturn)
    {
        // No offensive action exists after rounding: do not reserve hypothetical
        // rider targets or spend its cycle. The interception is already resolved.
        if (!(payload.hp > 0 || payload.poise > 0 || payload.ward > 0))
        {
            ctx.emit?.('combatCounterTriggered', event);
            return queue;
        }
        returnCarrier = Engagement.authorizeCounterRange(
            ctx,
            target,
            source,
            counter.carrier,
            carrier,
        );
        if (!returnCarrier)
        {
            return queue;
        }
        if (!CounterStackRule(ctx, target))
        {
            target.combatCounterReturnedCycle = target.combatOwnerCycle || 0;
        }
    }
    // One damage and one Poise action per root: the range reservation (bindReservedRootSites) admits a single return action. Under the card-stack rule the
    // lump is the sum of the per-hit returns, which the event lists hit by hit (counterHits).
    if (payload.hp > 0)
    {
        enqueue({ op: 'damage', amount: payload.hp });
    }
    if (payload.poise > 0)
    {
        enqueue({ op: 'poiseDamage', amount: payload.poise });
    }
    if (payload.ward > 0)
    {
        enqueue({ op: 'wardDamage', amount: payload.ward });
    }
    if (queue.length)
    {
        const group = enqueueExpandedAction(
            ctx,
            queue,
            {
                source: target,
                target: source,
                carrier: queue[0].card,
            },
        );
        if (group)
        {
            group.counterReturn = event;
        }
    }
    else
    {
        ctx.emit?.('combatCounterTriggered', event);
    }
    return queue;
}

/** One shared round boundary, rather than separate player/enemy owner-end clocks. */
export function decayStanceRoundStart(ctx)
{
    if ((ctx.sharedExpansionVersion ?? ctx.combatExpansionVersion) !== 2 || ctx.turn <= 1)
    {
        return;
    }
    const rows = ctx.players
        ? [...ctx.players.values()].filter(seat => seat.entity?.combatExpansionVersion === 2).map(
            seat => ({
                entity: seat.entity,
                context: {
                    ...ctx,
                    player: seat.entity,
                    combatExpansionVersion: 2,
                    registries: ctx.registriesForPlayer?.(seat.id) || ctx.registries,
                },
            }),
        )
        : [{
            entity: ctx.player,
            context: ctx,
        }];
    rows.push(
        ...(ctx.enemies || []).map(entity => ({
            entity,
            context: {
                ...ctx,
                combatExpansionVersion: ctx.sharedExpansionVersion ?? ctx.combatExpansionVersion,
            },
        })),
    );
    for (const { entity, context } of rows)
    {
        if (!entity?.alive)
        {
            continue;
        }
        for (
            const [status, amount] of Object.entries(stanceRulesFor(context).roundStartDecay || {})
        )
        {
            if (entity.statuses?.[status]?.stacks > 0)
            {
                removeStatus(
                    context,
                    entity,
                    status,
                    { amount, reason: 'roundStart' },
                );
            }
        }
    }
}
