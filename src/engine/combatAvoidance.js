// Chance calculations are pure; only resolveAvoidance owns a committed draw.
import { combatExpansionMatchups } from '../content/combatMatchups.js';
import * as Statuses from './statuses.js';
import { rollD20Check } from './d20Chance.js';

const finite = value =>
    Number.isFinite(value)
        ? value
        : 0;
export function chanceMode({ advantage = false, disadvantage = false } = {})
{
    return Boolean(advantage) === Boolean(disadvantage)
        ? 'normal'
        : advantage
        ? 'advantage'
        : 'disadvantage';
}

export function effectiveChance(basePercent, flags = {})
{
    const p = Math.max(0, Math.min(100, finite(basePercent))) / 100;
    const mode = chanceMode(flags);
    return 100 * (mode === 'advantage'
        ? 1 - (1 - p) ** 2
        : mode === 'disadvantage'
        ? p ** 2
        : p);
}

/** The caller's seeded stream owns both dice; flags never stack. */
export function rollChanceDie(
    rng,
    die,
    flags = {},
    stream = 'combatAvoidance',
)
{
    const draw = () =>
        typeof rng.int === 'function'
            ? rng.int(
                stream,
                1,
                die,
            )
            : 1
                + Math.floor(
                    (typeof rng.float === 'function'
                        ? rng.float(stream)
                        : rng.next(stream)) * die,
                );
    const mode = chanceMode(flags);
    const dice = [draw()];
    if (mode !== 'normal')
    {
        dice.push(draw());
    }
    const keepHigh = mode !== 'disadvantage';
    return {
        dice,
        roll: keepHigh
            ? Math.max(...dice)
            : Math.min(...dice),
        mode,
    };
}

function attributesFor(ctx, entity)
{
    if (typeof ctx?.attributesForEntity === 'function')
    {
        return ctx.attributesForEntity(entity) || {};
    }
    if (entity?.attributes)
    {
        return entity.attributes;
    }
    const key = ctx?.playerIdForEntity?.(entity);
    const seat = key && ctx?.players?.get?.(key);
    return seat?.attributes || seat?.entity?.attributes
        || (entity === ctx?.player
            ? ctx.attributes
            : null)
        || {};
}

function trait(profile, name)
{
    return profile?.[name] === true || profile?.traits?.includes(name);
}

/** Armor class is authored equipment identity, distinct from carried load. */
export function evadeRollPreview(
    ctx,
    entity,
    profile,
    incomingDamage,
    { evadeBonus = 0, evadeDisabled = false } = {},
)
{
    const cfg = (ctx?.combatExpansionRules?.matchups || ctx?.combatExpansionMatchupRules
        || combatExpansionMatchups).evade;
    const prepared = entity?.combatEvade;
    const attrs = attributesFor(ctx, entity);
    const armorClass = entity?.armorClass || entity?.combatArmorClass
        || ctx?.armorClassForEntity?.(entity) || 'light';
    const penalty = cfg.armorPenalty[armorClass] ?? cfg.armorPenalty.light;
    const bonus = finite(attrs.dexterity) + Math.floor(finite(attrs.wisdom) / 5)
        + Math.floor(finite(attrs.intelligence) / 10) + finite(prepared?.bonus)
        + finite(entity?.evadeBonus)
        + finite(evadeBonus) - penalty;
    const difficulty = cfg.baseDC + Math.max(0, finite(incomingDamage))
        + finite(profile?.difficultyBonus)
        + (profile?.targeting === 'area'
            ? cfg.areaDifficulty[profile.range] || 0
            : 0);
    const eligible = !!prepared?.charges && !evadeDisabled && !trait(profile, 'unavoidable')
        && profile?.dodgeable !== false
        && (!prepared.whileStatus || entity.statuses?.[prepared.whileStatus]?.stacks > 0);
    let successes = 0;
    if (eligible)
    {
        for (let roll = 1; roll <= cfg.die; roll++)
        {
            if (roll + bonus > difficulty)
            {
                successes++;
            }
        }
    }
    const flags = {
        advantage: prepared?.advantage || entity?.evadeAdvantage
            || entity?.nextEvadeMode?.advantage,
        disadvantage: prepared?.disadvantage || entity?.evadeDisadvantage
            || entity?.nextEvadeMode?.disadvantage,
    };
    const baseChance = 100 * successes / cfg.die;
    return {
        eligible,
        bonus,
        difficulty,
        baseChance,
        chance: effectiveChance(baseChance, flags),
        flags,
    };
}

export function distancePreview(
    ctx,
    entity,
    incomingProfile,
)
{
    const cfg = (ctx?.combatExpansionRules?.matchups || ctx?.combatExpansionMatchupRules
        || combatExpansionMatchups).distance;
    const stance = entity?.combatStance;
    const position = stance?.range;
    const eligible = stance?.maneuver === 'ranged' && incomingProfile?.range === 'melee'
        && !trait(incomingProfile, 'closing') && !trait(incomingProfile, 'adequateReach')
        && !trait(incomingProfile, 'unavoidable');
    const base = position === 'ranged'
        ? cfg.rangedChance
        : position === 'reach'
        ? cfg.reachChance
        : 0;
    // The authored base stays in the preview and event payloads; the receipt shows the 5% step the d20 rolls (rollD20Check rounds too).
    const baseChance = eligible
        ? Math.max(0, Math.min(cfg.maximumBaseChance, base + finite(entity.distanceAvoidanceBonus)))
        : 0;
    const flags = {
        advantage: entity?.distanceAdvantage,
        disadvantage: entity?.distanceDisadvantage,
    };
    return {
        eligible: eligible && baseChance > 0,
        baseChance,
        chance: effectiveChance(baseChance, flags),
        flags,
    };
}

export function previewAvoidance(
    ctx,
    entity,
    profile,
    incomingDamage,
    options = {},
)
{
    const distance = distancePreview(
        ctx,
        entity,
        profile,
    );
    const evade = evadeRollPreview(
        ctx,
        entity,
        profile,
        incomingDamage,
        options,
    );
    if (ctx?.combatExpansionVersion === 2 || !(incomingDamage > 0))
    {
        distance.eligible = evade.eligible = false;
        distance.baseChance =
            distance.chance =
            evade.baseChance =
            evade.chance =
                0;
    }
    const prevention = ctx?.combatExpansionVersion === 2 && incomingDamage > 0
        ? entity?.statuses?.invulnerability?.stacks > 0
            ? 'invulnerability'
            : entity?.statuses?.decoy?.stacks > 0 && profile?.targeting === 'single'
                    && ['reach', 'ranged'].includes(profile?.range)
            ? 'decoy'
            : null
        : null;
    return {
        distance,
        evade,
        prevention,
        chance: prevention
            ? 100
            : distance.chance + (1 - distance.chance / 100) * evade.chance,
    };
}

function consumePrevention(
    ctx,
    target,
    prevention,
    outcome,
)
{
    Statuses.removeStatus(
        ctx,
        target,
        prevention,
        { amount: 1, reason: 'consumed' },
    );
    outcome.avoided = true;
    outcome.prevention = prevention;
}

function emitAvoidance(
    ctx,
    source,
    target,
    outcome,
)
{
    const sourceAction = source?.knowledgeAction;
    const actionSerial = sourceAction
        ? { enemyActionSerial: sourceAction.serial }
        : {};
    const seatIds = ctx.playerIdForEntity
        ? {
            sourcePlayerId: ctx.playerIdForEntity(source),
            targetPlayerId: ctx.playerIdForEntity(target),
        }
        : {};
    ctx.emit?.('combatAvoidanceResolved', {
        sourceId: source?.id,
        targetId: target?.id,
        ...actionSerial,
        ...seatIds,
        ...outcome,
    });
}

/**
 * Spends one preventing status stack (Invulnerability, Decoy) on an action that connected.
 * Profile combat rolls its own hit, so it asks only this part of resolveAvoidance.
 */
export function ResolvePrevention(
    ctx,
    source,
    target,
    profile,
    incomingDamage,
)
{
    const { prevention, chance } = previewAvoidance(
        ctx,
        target,
        profile,
        incomingDamage,
    );
    if (!prevention)
    {
        return null;
    }
    const outcome = {
        resolved: true,
        avoided: false,
        distance: null,
        evade: null,
        chance,
    };
    consumePrevention(
        ctx,
        target,
        prevention,
        outcome,
    );
    emitAvoidance(
        ctx,
        source,
        target,
        outcome,
    );
    return outcome;
}

/** Mutates only a prepared charge and receipt after the action is accepted. */
export function resolveAvoidance(
    ctx,
    source,
    target,
    profile,
    incomingDamage,
    options = {},
    saved = null,
)
{
    if (saved?.resolved)
    {
        return saved;
    }
    const preview = previewAvoidance(
        ctx,
        target,
        profile,
        incomingDamage,
        options,
    );
    const outcome = {
        resolved: true,
        avoided: false,
        distance: null,
        evade: null,
        chance: preview.chance,
        ...(options.hitCheck
            ? { hitCheck: true }
            : {}),
    };
    if (preview.prevention)
    {
        consumePrevention(
            ctx,
            target,
            preview.prevention,
            outcome,
        );
    }
    if (incomingDamage > 0 && !outcome.avoided && preview.distance.eligible)
    {
        // Rolled as a d20 (owner, 2026-11-01): avoided on d20 >= 21 - round(chance% / 5); advantage keeps the higher die.
        const roll = rollD20Check(
            ctx.rng,
            'combatAvoidance',
            preview.distance.baseChance,
            preview.distance.flags,
        );
        outcome.distance = {
            dice: roll.rolls,
            roll: roll.roll,
            mode: roll.mode,
            chance: preview.distance.baseChance,
            target: roll.target,
            success: roll.success,
        };
        outcome.avoided = outcome.distance.success;
    }
    if (incomingDamage > 0 && !outcome.avoided && preview.evade.eligible)
    {
        const roll = rollChanceDie(
            ctx.rng,
            20,
            preview.evade.flags,
        );
        target.combatEvade.charges--;
        delete target.nextEvadeMode;
        outcome.evade = {
            ...roll,
            total: roll.roll + preview.evade.bonus,
            difficulty: preview.evade.difficulty,
            success: roll.roll + preview.evade.bonus > preview.evade.difficulty,
        };
        outcome.avoided = outcome.evade.success;
    }
    if (outcome.prevention || outcome.distance || outcome.evade)
    {
        emitAvoidance(
            ctx,
            source,
            target,
            outcome,
        );
    }
    return outcome;
}
