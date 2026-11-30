import { balance } from '../content/balance.js';
import { stanceMitigation } from './stanceMitigation.js';
import { proposalCardPlan, proposalContext } from './proposalStatusRuntime.js';
import { fixCoreEnabled, FixCoreBrokenRules } from '../model/fixCoreMechanics.js';
import * as StatusHelpers from '../framework/statusSemantics.js';
import { configuredStance } from '../model/profileStance.js';
import { TriangleRules, TriangleBeats, TriangleActionEffect } from '../model/stanceTriangle.js';
export const MANEUVERS = Object.freeze([
    'attack',
    'smash',
    'defend',
    'sweep',
    'counter',
    'casting',
]);
function policy(ctx, entity)
{
    const { rules } = proposalContext(ctx);
    for (const [id, row] of Object.entries(rules))
    {
        if ((entity.statuses?.[id]?.stacks || 0) > 0)
        {
            const behavior = row.behaviors?.find(b => b.kind === 'stanceCapacity');
            if (behavior)
            {
                return behavior;
            }
        }
    }
    return {};
}
export function stanceCapacity(ctx, entity)
{
    const p = policy(ctx, entity);
    return Math.min(
        p.maxStances ?? 2,
        Math.max(1, 1 + proposalCardPlan(ctx, entity, {}).additionalStanceCapacity),
    );
}
export function activeCombatStances(ctx, entity)
{
    if (!entity?.combatStance)
    {
        return [];
    }
    if (stanceCapacity(ctx, entity) <= 1)
    {
        return [entity.combatStance];
    }
    const unique = new Map();
    for (const stance of [...(entity.concurrentStances || []), entity.combatStance])
    {
        if (
            stance?.maneuver
            && (stance.expiresOnOwnerCycle == null
                || stance.expiresOnOwnerCycle > (entity.combatOwnerCycle || 0))
        )
        {
            unique.set(`${stance.camp}:${stance.maneuver}`, stance);
        }
    }
    return [...unique.values()].slice(-stanceCapacity(ctx, entity));
}
// Staggered is a forced, temporary condition (owner D13): it is never a chosen stance, so it is never remembered.
export function rememberCombatStance(ctx, entity, previous)
{
    // A resumed fight can pin a profile that still lists 'evade'; no row of it is ever written (Evade is not a stance, owner 2026-11-01).
    for (const row of [entity.combatStance, previous])
    {
        if (row?.maneuver === 'evade')
        {
            row.maneuver = 'defend';
        }
    }
    if (stanceCapacity(ctx, entity) <= 1)
    {
        delete entity.concurrentStances;
        return;
    }
    const existing = [...(entity.concurrentStances || []), previous, entity.combatStance].filter(
            row => row && row.maneuver !== 'staggered',
        ),
        unique = new Map();
    for (const stance of existing)
    {
        unique.set(`${stance.camp}:${stance.maneuver}`, stance);
    }
    entity.concurrentStances = [...unique.values()].slice(-stanceCapacity(ctx, entity));
}
export function trimCombatStances(ctx, entity)
{
    if (stanceCapacity(ctx, entity) <= 1)
    {
        delete entity.concurrentStances;
    }
    else
    {
        entity.concurrentStances = activeCombatStances(ctx, entity);
    }
}
const CONFIGURED_STANCE_MODE = 'configured';
const NO_PENALTY = 1;
// Stance-defense rules, as the run's registries carry them, else as authored.
function stanceDefenseRules(ctx)
{
    const configuredBalance = ctx?.registries?.balance;
    return configuredBalance?.stanceDefense || balance.stanceDefense;
}
function aliasedManeuver(aliases, maneuver)
{
    return Object.hasOwn(aliases, maneuver)
        ? aliases[maneuver]
        : maneuver;
}
function incomingManeuver(rules, carrier)
{
    const authoredManeuver = carrier.combatProfile?.maneuver || carrier.maneuver;
    return aliasedManeuver(rules.incomingManeuverAliases, authoredManeuver);
}
function hitBeatsStance(rules, profile, incoming, stance)
{
    // The matchups a profile without a configured stance module plays, and the penalty they carry.
    const matchups = profile?.mode === CONFIGURED_STANCE_MODE
        ? profile.matchups
        : rules.legacyMatchups;
    return !!matchups?.[incoming]?.includes(stance.maneuver);
}
function advantagePenalty(rules, profile, incoming, stance)
{
    if (!hitBeatsStance(rules, profile, incoming, stance))
    {
        return NO_PENALTY;
    }
    const fallbackMultiplier = rules.fallbackAdvantageMultiplier;
    return profile?.mode === CONFIGURED_STANCE_MODE
        ? profile.advantageMultiplier || fallbackMultiplier
        : fallbackMultiplier;
}
// One deterministic defense is selected for each hostile carrier, for preview
// and live receipts alike. It cannot apply two defense multipliers to one hit.
// Under the triangle a held stance the incoming stance beats takes its winnerMultiplier; the
// lowest factor defends, then an unbeaten stance, then the most recent one.
function triangleDefense(ctx, triangle, rows, carrier)
{
    const incoming = configuredStance(carrier, ctx);
    const beaten = row => Number(TriangleBeats(triangle, incoming, configuredStance(row, ctx)));
    // The incoming hit's matchup multiplier against this row (its bonus or its penalty).
    const effectOn = row => TriangleActionEffect(triangle, incoming, configuredStance(row, ctx));
    const order = (first, second) =>
    {
        const firstEffect = effectOn(first);
        const secondEffect = effectOn(second);
        return firstEffect.multiplier - secondEffect.multiplier
            || firstEffect.flat - secondEffect.flat
            || beaten(first) - beaten(second);
    };
    return [...rows].reverse().sort(order)[0];
}

export function defensiveCombatStance(ctx, entity, carrier = {})
{
    const rows = activeCombatStances(ctx, entity);
    if (rows.length < 2)
    {
        return entity?.combatStance;
    }
    const triangle = TriangleRules(ctx);
    if (triangle)
    {
        return triangleDefense(ctx, triangle, rows, carrier);
    }
    const rules = stanceDefenseRules(ctx);
    const incoming = incomingManeuver(rules, carrier);
    const profile = ctx.gameProfile?.modules?.stances;
    const priority = policy(ctx, entity).defensePriority || rules.defensePriority;
    const rank = stance =>
        priority.indexOf(aliasedManeuver(rules.priorityManeuverAliases, stance.maneuver));
    const damageFactor = stance =>
        advantagePenalty(rules, profile, incoming, stance)
        * stanceMitigation(ctx, incoming, stance.maneuver).multiplier;
    // A neutral advantage factor ties a beaten stance with an unbeaten one: the unbeaten one defends.
    const beaten = stance => Number(hitBeatsStance(rules, profile, incoming, stance));
    const byDefense = (first, second) =>
        damageFactor(first) - damageFactor(second)
        || beaten(first) - beaten(second)
        || rank(first) - rank(second);
    return [...rows].sort(byDefense)[0];
}

// Core 2: a Poise break puts the owner in the Staggered stance and never adds a `staggered` status, yet content gates
// on hasStatus(..., 'staggered'). This is the one place that answers "is it staggered" for predicates and previews.
export function isStaggered(ctx, entity)
{
    if (!entity || !fixCoreEnabled(ctx))
    {
        return false;
    }
    // Wave 3: under `poise.breakRule: "broken"` the word on cards is Broken, and only a Poise break earns it (entity.broken).
    if (FixCoreBrokenRules(ctx))
    {
        return !!entity.broken;
    }
    return activeCombatStances(ctx, entity).some(row => row?.maneuver === 'staggered');
}
/** Status stacks, counting the Core Staggered stance as one `staggered` stack. */
export function statusStacksWithStance(ctx, entity, statusId)
{
    const stacks = StatusHelpers.getStacks(entity, statusId);
    return stacks > 0 || statusId !== 'staggered' || !isStaggered(ctx, entity) ? stacks : 1;
}
