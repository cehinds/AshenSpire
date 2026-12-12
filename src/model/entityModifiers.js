// Single generic modifier, retain-choice, and equipment-budget evaluator for all entities
// (weapons, armor, relics, statuses, stances, characters). Zero bespoke item methods.
import { entityModifiers as config } from '../content/generated/entityModifiers.js';
import { FeedModifiersOf } from './derivedStatFeeds.js';
import { DynamicEntryModifiers } from '../engine/dynamicEntryHooks.js';
import { ResolveModifierStack } from './modifierStack.js';
import { PassiveDerivedChanges } from './passiveDerivedPools.js';

export const MODIFIER_TARGET = Object.freeze(config.targets);
export const MODIFIER_OP = Object.freeze(config.ops);
export const MODIFIER_TRANSITION = Object.freeze(config.transitions);
export const DEFAULT_EQUIPMENT_BUDGET = Object.freeze(config.defaults.budget);
export const REACTION_GRANTS = Object.freeze(config.reactionGrants);

const STAT_PREFIX = config.statPrefix;
const PLAYER_KIND = config.playerKind;
const ETHEREAL_KEYWORD = config.etherealKeyword;
const TAG_PREFIXES = config.tagPrefixes;
const ZERO = config.defaults.zero;
const ONE = config.defaults.one;
const MIN_HP = config.defaults.minHp;
const TRIGGER_WEIGHT = config.defaults.triggerWeight;
const MODIFIERS_FIELD = config.modifiersField;
const BENEFIT_SIGN = config.defaults.benefitSignByTarget;
const SOURCE_FIELD = config.stacking.fields.source;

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
    if (entity?.kind === PLAYER_KIND && ctx?.playerKey)
    {
        return ctx.playerKey;
    }
    return entity?.id;
}

function ownField(entity, field)
{
    return Array.isArray(entity?.[field]) ? entity[field] : [];
}

// A mounted modifier says where it came from, so a breakdown can name the item or relic.
function withSource(row, field, mount)
{
    if (field !== MODIFIERS_FIELD || !row)
    {
        return row;
    }
    return {
        ...row,
        [SOURCE_FIELD]: row[SOURCE_FIELD] ?? {
            kind: mount.kind,
            id: mount.id,
        },
    };
}

function mountedField(ctx, entity, field)
{
    const out = [];
    const key = ownerKeyOf(ctx, entity);
    const mounts = key && ctx?.propertyMounts?.[key];
    if (!mounts)
    {
        return out;
    }
    for (const sourceKey of Object.keys(mounts).sort())
    {
        const mount = mounts[sourceKey];
        for (const rule of mount?.rules || [])
        {
            out.push(...ownField(rule, field).map(row => withSource(row, field, mount)));
        }
    }
    return out;
}

/** The `field` arrays an entity carries itself plus every mounted carrier's rules add. */
export function CollectCarrierField(ctx, entity, field)
{
    return [...ownField(entity, field), ...mountedField(ctx, entity, field)];
}

/** Collects active JSON modifiers[] from an entity and all of its mounted equipment/relics. */
export function CollectEntityModifiers(ctx, entity)
{
    return [
        ...ownField(entity, MODIFIERS_FIELD),
        ...FeedModifiersOf(ctx, entity),
        ...DynamicEntryModifiers(ctx, entity),
        ...mountedField(ctx, entity, MODIFIERS_FIELD),
    ];
}

// A caller's own reader wins; else the fight's, read as the entity holding the modifier.
function amountReaderOf(ctx, entity, readAmount)
{
    if (readAmount)
    {
        return readAmount;
    }
    if (!ctx?.evalModifierAmount)
    {
        return null;
    }
    return amount => ctx.evalModifierAmount(amount, { owner: entity });
}

/** Evaluates a list of modifiers targeting `target` over `baseValue`, gating optional `if` clauses. */
export function EvaluateModifiers(
    modifiers,
    target,
    baseValue = ZERO,
    predicateCheck = null,
    readAmount = null,
)
{
    return ResolveModifierStack(modifiers, target, baseValue, predicateCheck, readAmount).value;
}

/** The same resolution with its steps: { base, value, steps } for a breakdown. */
export function ResolveEntityModifiers(
    ctx,
    entity,
    target,
    baseValue = ZERO,
    predicateCheck = null,
    readAmount = null,
)
{
    return ResolveModifierStack(
        CollectEntityModifiers(ctx, entity),
        target,
        baseValue,
        predicateCheck,
        amountReaderOf(ctx, entity, readAmount),
    );
}

/** Applies all matching entity modifiers for `target` onto `baseValue`. */
export function ApplyEntityModifiers(
    ctx,
    entity,
    target,
    baseValue = ZERO,
    predicateCheck = null,
    readAmount = null,
)
{
    const modifiers = CollectEntityModifiers(ctx, entity);
    if (!modifiers.length)
    {
        return baseValue;
    }
    return EvaluateModifiers(
        modifiers,
        target,
        baseValue,
        predicateCheck,
        amountReaderOf(ctx, entity, readAmount),
    );
}

/** Net additive delta of matching entity modifiers for `target`. */
export function ModifierDelta(ctx, entity, target, predicateCheck = null)
{
    return ApplyEntityModifiers(ctx, entity, target, ZERO, predicateCheck);
}

/** Entity attributes with all active stat.<id> modifiers applied live (for example in-stance bonuses). */
export function EffectiveEntityAttributes(
    ctx,
    entity,
    baseAttributes,
    predicateCheck = null,
    readAmount = null,
)
{
    const modifiers = CollectEntityModifiers(ctx, entity);
    if (!modifiers.length)
    {
        return baseAttributes || {};
    }
    const readNumber = amountReaderOf(ctx, entity, readAmount);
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
        result[id] = EvaluateModifiers(modifiers, StatModifierTarget(id), base, predicateCheck, readNumber);
    }
    return result;
}

/** Applies mounted pool.hp / pool.stamina / pool.mana / pool.draw modifiers idempotently without floor-clamp drift. */
export function ApplyPoolModifiersToEntity(ctx, entity, predicateCheck = null, readAmount = null)
{
    if (!entity)
    {
        return;
    }
    const prior = entity._appliedPoolDeltas || { hp: ZERO, stamina: ZERO, mana: ZERO, draw: ZERO };
    const baseHp = Number.isFinite(entity.maxHp) ? entity.maxHp - prior.hp : null;
    const baseSp = Number.isFinite(entity.maxStamina) ? entity.maxStamina - prior.stamina : null;
    const baseMp = Number.isFinite(entity.maxMana) ? entity.maxMana - prior.mana : null;
    const baseDraw = Number.isFinite(entity.drawPerTurn) ? entity.drawPerTurn - prior.draw : null;
    // Attribute modifiers first, then the derived stats they feed, then the pool modifiers.
    const stored = entity.attributes || {};
    const readNumber = amountReaderOf(ctx, entity, readAmount);
    const effective = EffectiveEntityAttributes(ctx, entity, stored, predicateCheck, readNumber);
    const derived = PassiveDerivedChanges(ctx, entity, effective, config.derivedPoolStats);

    const poolWith = (target, base, floor, derivedChange) => (base === null
        ? null
        : Math.max(floor, Math.trunc(ApplyEntityModifiers(
            ctx,
            entity,
            target,
            base + (derivedChange ?? ZERO),
            predicateCheck,
            readNumber,
        ))));
    const nextHp = poolWith(MODIFIER_TARGET.poolHp, baseHp, MIN_HP, derived.hp);
    const nextSp = poolWith(MODIFIER_TARGET.poolStamina, baseSp, ZERO, derived.stamina);
    const nextMp = poolWith(MODIFIER_TARGET.poolMana, baseMp, ZERO, derived.mana);
    const nextDraw = poolWith(MODIFIER_TARGET.poolDraw, baseDraw, ZERO, derived.draw);

    const applied = {
        hp: nextHp === null ? ZERO : nextHp - baseHp,
        stamina: nextSp === null ? ZERO : nextSp - baseSp,
        mana: nextMp === null ? ZERO : nextMp - baseMp,
        draw: nextDraw === null ? ZERO : nextDraw - baseDraw,
    };
    const dHp = applied.hp - prior.hp;
    const dSp = applied.stamina - prior.stamina;
    const dMp = applied.mana - prior.mana;
    const dDraw = applied.draw - prior.draw;

    if (dHp && nextHp !== null)
    {
        entity.maxHp = nextHp;
        entity.hp = Math.min(nextHp, Math.max(MIN_HP, (entity.hp ?? nextHp) + dHp));
    }
    if (dSp && nextSp !== null)
    {
        entity.maxStamina = nextSp;
        entity.energyMax = nextSp;
        entity.stamina = Math.min(nextSp, Math.max(ZERO, (entity.stamina ?? nextSp) + dSp));
        entity.energy = entity.stamina;
    }
    if (dMp && nextMp !== null)
    {
        entity.maxMana = nextMp;
        entity.mana = Math.min(nextMp, Math.max(ZERO, (entity.mana ?? nextMp) + dMp));
    }
    if (dDraw && nextDraw !== null)
    {
        entity.drawPerTurn = nextDraw;
        if (entity === ctx?.player && Number.isFinite(ctx?.drawPerTurn))
        {
            ctx.drawPerTurn = Math.max(ZERO, ctx.drawPerTurn + dDraw);
        }
    }
    entity._appliedPoolDeltas = applied;
}

function cardDefinition(card, resolveDef)
{
    if (!resolveDef)
    {
        return card;
    }
    return resolveDef(card) || card;
}

function isEtherealCard(def)
{
    return Array.isArray(def?.keywords) && def.keywords.includes(ETHEREAL_KEYWORD);
}

function cardMatchesTag(def, tag)
{
    if (!tag)
    {
        return true;
    }
    const tags = [...(def?.authoredTags || []), ...(def?.tags || [])];
    if (tags.includes(tag) || def?.type === tag)
    {
        return true;
    }
    return TAG_PREFIXES.some((prefix) => tags.includes(prefix + tag));
}

/** Resolves an extended retain action supporting real hand instances, Ethereal exclusion, tag filters, and stacking. */
export function ResolveRetainAction(ctx, owner, hand, eff, count, resolveDef = null)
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
    {
        if (owner.combatRetainedCards.includes(card.instanceId))
        {
            return false;
        }
        const def = cardDefinition(card, resolveDef);
        return !isEtherealCard(def) && cardMatchesTag(def, tag);
    });
    const chosenIds = Array.isArray(ctx?.retainChoiceIds)
        ? [...new Set(ctx.retainChoiceIds)]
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
    const triggers = Array.isArray(item?.triggers)
        ? item.triggers
        : (Array.isArray(item?.eventTriggers) ? item.eventTriggers : []);
    const effectCount = modifiers.length + triggers.length;
    let netBudget = ZERO;
    let hasDrawback = false;
    let hasCondition = triggers.length > ZERO;
    for (const mod of modifiers)
    {
        const sign = BENEFIT_SIGN?.[mod?.target] ?? ONE;
        const raw = Number(mod?.weight ?? mod?.delta ?? mod?.amount ?? mod?.value ?? ZERO);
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
