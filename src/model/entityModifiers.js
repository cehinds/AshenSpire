// Single generic modifier, retain-choice, and equipment-budget evaluator for all entities
// (weapons, armor, relics, statuses, stances, characters). Zero bespoke item methods.
import { entityModifiers as config } from '../content/generated/entityModifiers.js';

export const MODIFIER_TARGET = Object.freeze(config.targets);
export const MODIFIER_OP = Object.freeze(config.ops);
export const MODIFIER_TRANSITION = Object.freeze(config.transitions);
export const DEFAULT_EQUIPMENT_BUDGET = Object.freeze(config.defaults.budget);

const STAT_PREFIX = config.statPrefix;
const TAG_PREFIXES = config.tagPrefixes;
const ZERO = config.defaults.zero;
const ONE = config.defaults.one;
const MIN_HP = config.defaults.minHp;
const TRIGGER_WEIGHT = config.defaults.triggerWeight;
const BENEFIT_SIGN = config.defaults.benefitSignByTarget;

/** Builds the modifier target key for any attribute id (for example stat.might). */
export function StatModifierTarget(attributeId)
{
    return STAT_PREFIX + attributeId;
}

function ownerKeyOf(ctx, entity)
{
    if (ctx?.playerIdForEntity)
    {
        return ctx.playerIdForEntity(entity) || entity?.id;
    }
    return entity?.id;
}

/** Collects active JSON modifiers[] from an entity and all of its mounted equipment/relics. */
export function CollectEntityModifiers(ctx, entity)
{
    const out = [];
    if (Array.isArray(entity?.modifiers))
    {
        out.push(...entity.modifiers);
    }
    const key = ownerKeyOf(ctx, entity);
    const mounts = key && ctx?.propertyMounts?.[key];
    if (mounts)
    {
        for (const sourceKey of Object.keys(mounts).sort())
        {
            for (const rule of mounts[sourceKey]?.rules || [])
            {
                if (Array.isArray(rule?.modifiers))
                {
                    out.push(...rule.modifiers);
                }
            }
        }
    }
    return out;
}

function applyOne(current, rule)
{
    const op = rule.op || MODIFIER_OP.add;
    const amount = Number(rule.delta ?? rule.amount ?? rule.value);
    if (!Number.isFinite(amount))
    {
        return current;
    }
    if (op === MODIFIER_OP.mul)
    {
        return current * amount;
    }
    if (op === MODIFIER_OP.set)
    {
        return amount;
    }
    if (op === MODIFIER_OP.min)
    {
        return Math.max(current, amount);
    }
    if (op === MODIFIER_OP.max)
    {
        return Math.min(current, amount);
    }
    return current + amount;
}

/** Evaluates a list of modifiers targeting `target` over `baseValue`, gating optional `if` clauses. */
export function EvaluateModifiers(modifiers, target, baseValue = ZERO, predicateCheck = null)
{
    let value = baseValue;
    for (const rule of modifiers || [])
    {
        if (!rule || rule.target !== target)
        {
            continue;
        }
        if (rule.if && (!predicateCheck || !predicateCheck(rule.if)))
        {
            continue;
        }
        value = applyOne(value, rule);
    }
    return value;
}

/** Applies all matching entity modifiers for `target` onto `baseValue`. */
export function ApplyEntityModifiers(ctx, entity, target, baseValue = ZERO, predicateCheck = null)
{
    const modifiers = CollectEntityModifiers(ctx, entity);
    if (!modifiers.length)
    {
        return baseValue;
    }
    return EvaluateModifiers(modifiers, target, baseValue, predicateCheck);
}

/** Net additive delta of matching entity modifiers for `target`. */
export function ModifierDelta(ctx, entity, target, predicateCheck = null)
{
    return ApplyEntityModifiers(ctx, entity, target, ZERO, predicateCheck);
}

/** Entity attributes with all active stat.<id> modifiers applied live (for example in-stance bonuses). */
export function EffectiveEntityAttributes(ctx, entity, baseAttributes, predicateCheck = null)
{
    const modifiers = CollectEntityModifiers(ctx, entity);
    if (!modifiers.length)
    {
        return baseAttributes || {};
    }
    const result = { ...(baseAttributes || {}) };
    const touched = new Set();
    for (const rule of modifiers)
    {
        if (rule?.target?.startsWith?.(STAT_PREFIX))
        {
            touched.add(rule.target.slice(STAT_PREFIX.length));
        }
    }
    for (const id of touched)
    {
        const base = Number(result[id]) || ZERO;
        result[id] = EvaluateModifiers(modifiers, StatModifierTarget(id), base, predicateCheck);
    }
    return result;
}

/** Applies mounted pool.hp / pool.stamina / pool.mana / pool.draw modifiers idempotently on an entity. */
export function ApplyPoolModifiersToEntity(ctx, entity, predicateCheck = null)
{
    if (!entity)
    {
        return;
    }
    const prior = entity._appliedPoolModifiers || { hp: ZERO, stamina: ZERO, mana: ZERO, draw: ZERO };
    const next = {
        hp: Math.trunc(ModifierDelta(ctx, entity, MODIFIER_TARGET.poolHp, predicateCheck)),
        stamina: Math.trunc(ModifierDelta(ctx, entity, MODIFIER_TARGET.poolStamina, predicateCheck)),
        mana: Math.trunc(ModifierDelta(ctx, entity, MODIFIER_TARGET.poolMana, predicateCheck)),
        draw: Math.trunc(ModifierDelta(ctx, entity, MODIFIER_TARGET.poolDraw, predicateCheck)),
    };
    const dHp = next.hp - prior.hp;
    const dSp = next.stamina - prior.stamina;
    const dMp = next.mana - prior.mana;
    const dDraw = next.draw - prior.draw;
    if (dHp && Number.isFinite(entity.maxHp))
    {
        entity.maxHp = Math.max(MIN_HP, entity.maxHp + dHp);
        entity.hp = Math.min(entity.maxHp, Math.max(MIN_HP, (entity.hp ?? entity.maxHp) + dHp));
    }
    if (dSp && Number.isFinite(entity.maxStamina))
    {
        entity.maxStamina = Math.max(ZERO, entity.maxStamina + dSp);
        entity.energyMax = entity.maxStamina;
        entity.stamina = Math.min(entity.maxStamina, Math.max(ZERO, (entity.stamina ?? entity.maxStamina) + dSp));
        entity.energy = entity.stamina;
    }
    if (dMp && Number.isFinite(entity.maxMana))
    {
        entity.maxMana = Math.max(ZERO, entity.maxMana + dMp);
        entity.mana = Math.min(entity.maxMana, Math.max(ZERO, (entity.mana ?? entity.maxMana) + dMp));
    }
    if (dDraw && Number.isFinite(entity.drawPerTurn))
    {
        entity.drawPerTurn = Math.max(ZERO, entity.drawPerTurn + dDraw);
        if (entity === ctx?.player && Number.isFinite(ctx?.drawPerTurn))
        {
            ctx.drawPerTurn = Math.max(ZERO, ctx.drawPerTurn + dDraw);
        }
    }
    entity._appliedPoolModifiers = next;
}

function cardMatchesTag(card, tag)
{
    if (!tag)
    {
        return true;
    }
    const tags = [...(card?.authoredTags || []), ...(card?.tags || [])];
    if (tags.includes(tag) || card?.type === tag)
    {
        return true;
    }
    return TAG_PREFIXES.some((prefix) => tags.includes(prefix + tag));
}

/** Resolves an extended retain action supporting tag filters, choose-max allowances, and stacking. */
export function ResolveRetainAction(ctx, owner, hand, eff, count)
{
    if (!owner || !Array.isArray(hand) || count <= ZERO)
    {
        return [];
    }
    const tag = eff?.tag || null;
    owner.combatRetainedCards ||= [];
    if (eff?.choose)
    {
        owner.combatRetainAllowances ||= [];
        const existing = owner.combatRetainAllowances.find((row) => (row.tag || null) === tag);
        if (existing)
        {
            existing.max += count;
        }
        else
        {
            owner.combatRetainAllowances.push({ tag, max: count });
        }
    }
    const eligible = hand.filter((card) =>
        !owner.combatRetainedCards.includes(card.instanceId) && cardMatchesTag(card, tag)
    );
    const chosenIds = Array.isArray(ctx?.retainChoiceIds)
        ? ctx.retainChoiceIds
        : null;
    const picks = chosenIds
        ? chosenIds
            .map((id) => eligible.find((card) => card.instanceId === id))
            .filter(Boolean)
            .slice(ZERO, count)
        : eligible.slice(ZERO, count);
    for (const card of picks)
    {
        owner.combatRetainedCards.push(card.instanceId);
    }
    return picks;
}

/** Evaluates an item's modifiers[] + triggers[] against JSON equipment budget rules. */
export function EvaluateEquipmentBudget(item, rules = DEFAULT_EQUIPMENT_BUDGET)
{
    const modifiers = Array.isArray(item?.modifiers) ? item.modifiers : [];
    const triggers = Array.isArray(item?.triggers) ? item.triggers : [];
    const effectCount = modifiers.length + triggers.length;
    let netBudget = ZERO;
    let hasDrawback = false;
    let hasCondition = triggers.length > ZERO;
    for (const mod of modifiers)
    {
        const sign = BENEFIT_SIGN?.[mod?.target] ?? ONE;
        const raw = Number(mod?.weight ?? mod?.delta ?? mod?.amount ?? ZERO);
        const weight = mod?.weight !== undefined ? raw : raw * sign;
        if (Number.isFinite(weight))
        {
            netBudget += weight;
            if (weight < ZERO)
            {
                hasDrawback = true;
            }
        }
        if (mod?.if)
        {
            hasCondition = true;
        }
    }
    for (const trig of triggers)
    {
        const weight = Number(trig?.weight ?? TRIGGER_WEIGHT);
        if (Number.isFinite(weight))
        {
            netBudget += weight;
            if (weight < ZERO)
            {
                hasDrawback = true;
            }
        }
    }
    const minEffects = rules?.minEffects ?? DEFAULT_EQUIPMENT_BUDGET.minEffects;
    const maxEffects = rules?.maxEffects ?? DEFAULT_EQUIPMENT_BUDGET.maxEffects;
    const minBudget = rules?.minBudget ?? DEFAULT_EQUIPMENT_BUDGET.minBudget;
    const maxBudget = rules?.maxBudget ?? DEFAULT_EQUIPMENT_BUDGET.maxBudget;
    const needTradeoff = rules?.requireDrawbackOrCondition ?? DEFAULT_EQUIPMENT_BUDGET.requireDrawbackOrCondition;
    const inEffectRange = effectCount >= minEffects && effectCount <= maxEffects;
    const inBudgetRange = netBudget >= minBudget && netBudget <= maxBudget;
    const meetsTradeoff = !needTradeoff || hasDrawback || hasCondition;
    return {
        effectCount,
        netBudget,
        hasDrawback,
        hasCondition,
        valid: inEffectRange && inBudgetRange && meetsTradeoff,
    };
}
