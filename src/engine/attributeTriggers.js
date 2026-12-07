// src/engine/attributeTriggers.js — runtime evaluator for attribute-attached triggered rules
// (`WHEN` -> `IF` -> `LIMIT / ODDS` -> `DO`). Headless, deterministic, enqueues standard opcodes.
import { ActiveAttributes } from '../model/attributeCatalog.js';

function liveAttrValue(entity, id)
{
    const value = Number(entity?.attributes?.[id]);
    return Number.isFinite(value) ? value : 0;
}

const PERCENT_SCALE = 100;
const TRIGGER_RNG_STREAM = 'misc';

export const ATTRIBUTE_TRIGGER_EVENTS = Object.freeze([
    'cardPlayed',
    'playerTurnStart',
    'playerTurnEnd',
    'damageDealt',
    'hpLost',
    'blockGained',
    'enemyDied',
    'combatStart',
    'statusApplied',
]);

export const ATTRIBUTE_TRIGGER_OPS = Object.freeze([
    'block',
    'damage',
    'heal',
    'restoreMana',
    'restoreStamina',
    'draw',
    'applyStatus',
    'changeAttribute',
]);

const EVENT_ALIASES = Object.freeze({
    turnStart: ['playerTurnStart', 'ownerTurnStart'],
    turnEnd: ['playerTurnEnd', 'ownerTurnEnd'],
    damageTaken: ['hpLost'],
});

const OP_ALIASES = Object.freeze({
    gainBlock: 'block',
    dealDamage: 'damage',
    gainMana: 'restoreMana',
    gainStamina: 'restoreStamina',
});

function eventMatchesWhen(when, eventType)
{
    if (!when || !eventType)
    {
        return false;
    }
    if (when === eventType)
    {
        return true;
    }
    const aliases = EVENT_ALIASES[when];
    return Array.isArray(aliases) && aliases.includes(eventType);
}

function normalizeCardType(card, event)
{
    return String(
        event?.cardType
        || card?.type
        || '',
    ).toLowerCase();
}

function cardIsSpell(card, event)
{
    const cardType = normalizeCardType(card, event);
    if (cardType === 'spell' || event?.abilityKind === 'spell' || card?.abilityKind === 'spell')
    {
        return true;
    }
    if (card?.damageSchool === 'magic' || card?.combatProfile?.camp === 'spell' || Number(card?.manaCost) > 0)
    {
        return true;
    }
    const tags = [
        ...(Array.isArray(event?.cardTags) ? event.cardTags : []),
        ...(Array.isArray(card?.tags) ? card.tags : []),
        ...(Array.isArray(card?.authoredTags) ? card.authoredTags : []),
    ];
    return tags.some(tag =>
    {
        const id = typeof tag === 'string'
            ? tag
            : tag?.id;
        return id === 'spell' || id === 'magic' || String(id || '').startsWith('school:');
    });
}

function matchesCondition(condition, ctx, owner, attrValue, event, card)
{
    if (!condition || typeof condition !== 'object')
    {
        return true;
    }
    if (Number.isFinite(condition.minAttribute) && attrValue < condition.minAttribute)
    {
        return false;
    }
    if (Number.isFinite(condition.maxAttribute) && attrValue > condition.maxAttribute)
    {
        return false;
    }
    if (condition.cardType)
    {
        const wanted = String(condition.cardType).toLowerCase();
        const actual = normalizeCardType(card, event);
        if (wanted === 'spell')
        {
            if (!cardIsSpell(card, event))
            {
                return false;
            }
        }
        else if (actual !== wanted)
        {
            return false;
        }
    }
    if (condition.cardTag)
    {
        const tags = [
            ...(Array.isArray(event?.cardTags) ? event.cardTags : []),
            ...(Array.isArray(card?.tags) ? card.tags : []),
            ...(Array.isArray(card?.authoredTags) ? card.authoredTags : []),
        ].map(tag => (typeof tag === 'string' ? tag : tag?.id));
        if (!tags.includes(condition.cardTag))
        {
            return false;
        }
    }
    if (condition.school)
    {
        const school = String(
            card?.combatProfile?.school
            || card?.school
            || card?.damageSchool
            || '',
        ).toLowerCase();
        if (school !== String(condition.school).toLowerCase())
        {
            return false;
        }
    }
    if (Number.isFinite(condition.maxHpPct) && owner?.maxHp > 0)
    {
        const hpPct = (owner.hp / owner.maxHp) * PERCENT_SCALE;
        if (hpPct > condition.maxHpPct)
        {
            return false;
        }
    }
    if (condition.hasStatus && !(owner?.statuses?.[condition.hasStatus]?.stacks > 0))
    {
        return false;
    }
    return true;
}

function readTriggerGate(ctx, gateKey)
{
    if (ctx.triggerState instanceof Map)
    {
        let st = ctx.triggerState.get(gateKey);
        if (!st)
        {
            st = { fires: 0, turn: -1, turnFires: 0 };
            ctx.triggerState.set(gateKey, st);
        }
        return st;
    }
    ctx.triggerState ||= {};
    ctx.triggerState[gateKey] ||= { fires: 0, turn: -1, turnFires: 0 };
    return ctx.triggerState[gateKey];
}

function checkAndConsumeGate(ctx, gateKey, limit)
{
    if (!limit || typeof limit !== 'object')
    {
        return true;
    }
    const state = readTriggerGate(ctx, gateKey);
    const currentTurn = Number.isInteger(ctx.turn)
        ? ctx.turn
        : 0;
    if (state.turn !== currentTurn)
    {
        state.turn = currentTurn;
        state.turnFires = 0;
    }
    if (limit.once && state.fires >= 1)
    {
        return false;
    }
    if (Number.isInteger(limit.perCombat) && limit.perCombat > 0 && state.fires >= limit.perCombat)
    {
        return false;
    }
    if (Number.isInteger(limit.perTurn) && limit.perTurn > 0 && state.turnFires >= limit.perTurn)
    {
        return false;
    }
    state.fires += 1;
    state.turnFires += 1;
    return true;
}

function passesOdds(ctx, odds)
{
    const chance = odds?.chancePct;
    if (!Number.isFinite(chance) || chance >= PERCENT_SCALE)
    {
        return true;
    }
    if (chance <= 0)
    {
        return false;
    }
    const sample = typeof ctx?.rng?.float === 'function'
        ? ctx.rng.float(TRIGGER_RNG_STREAM)
        : Math.random();
    return sample * PERCENT_SCALE < chance;
}

function resolveAmount(action, attrValue)
{
    const scaleByAttribute = action.scaleByAttribute !== false;
    const scale = Number.isFinite(action.scale)
        ? action.scale
        : (scaleByAttribute ? 1 : 0);
    const flat = Number.isFinite(action.flat)
        ? action.flat
        : 0;
    const raw = (scaleByAttribute ? attrValue * scale : 0) + flat;
    const rounding = action.rounding || 'floor';
    if (rounding === 'ceil')
    {
        return Math.ceil(raw);
    }
    if (rounding === 'round')
    {
        return Math.round(raw);
    }
    return Math.floor(raw);
}

function buildEffect(action, amount)
{
    const op = OP_ALIASES[action.op] || action.op;
    const target = action.target || 'self';
    if (op === 'block' || op === 'damage' || op === 'heal' || op === 'restoreMana' || op === 'restoreStamina')
    {
        if (amount <= 0)
        {
            return null;
        }
        return {
            op,
            target,
            amount,
            ...(op === 'block' || op === 'damage' ? { skipRatingBonus: true } : {}),
        };
    }
    if (op === 'draw')
    {
        if (amount <= 0)
        {
            return null;
        }
        return { op: 'draw', target: 'self', amount };
    }
    if (op === 'applyStatus' && action.status && amount > 0)
    {
        return {
            op: 'applyStatus',
            target,
            status: action.status,
            stacks: amount,
        };
    }
    if (op === 'changeAttribute' && action.attribute && amount !== 0)
    {
        return {
            op: 'changeAttribute',
            target,
            attribute: action.attribute,
            amount,
            thisTurn: Boolean(action.thisTurn),
        };
    }
    return null;
}

/** Returns true if any active attribute has an enabled triggered rule listening for `eventType`. */
export function HasAttributeTriggersForEvent(ctx, eventType)
{
    const defs = ActiveAttributes(ctx?.registries);
    return defs.some(attrDef =>
        Array.isArray(attrDef.triggeredRules)
        && attrDef.triggeredRules.some(rule =>
            rule && rule.enabled !== false && eventMatchesWhen(rule.when, eventType)));
}

/** Evaluates and enqueues all matching attribute triggered rules for `event`. */
export function ScanAttributeTriggers(ctx, event, owners, card = null)
{
    if (!ctx || !event || !Array.isArray(owners) || owners.length === 0 || typeof ctx.enqueue !== 'function')
    {
        return;
    }
    const defs = ActiveAttributes(ctx.registries);
    const activeRules = defs.filter(attrDef =>
        Array.isArray(attrDef.triggeredRules) && attrDef.triggeredRules.length > 0);
    if (activeRules.length === 0)
    {
        return;
    }
    const resolvedCard = card || (event.cardId && ctx.registries?.cards?.has?.(event.cardId)
        ? ctx.registries.cards.get(event.cardId)
        : null);
    for (const owner of owners)
    {
        if (!owner || owner.alive === false)
        {
            continue;
        }
        for (const attrDef of activeRules)
        {
            const attrValue = liveAttrValue(owner, attrDef.id);
            attrDef.triggeredRules.forEach((rule, index) =>
            {
                if (!rule || rule.enabled === false || !eventMatchesWhen(rule.when, event.type))
                {
                    return;
                }
                if (event.sourceKind === 'enemy' && owner.kind === 'player' && event.type === 'cardPlayed')
                {
                    return;
                }
                if (event.type === 'hpLost' && event.targetId && event.targetId !== owner.id)
                {
                    return;
                }
                if (!matchesCondition(rule.if, ctx, owner, attrValue, event, resolvedCard))
                {
                    return;
                }
                if (!passesOdds(ctx, rule.odds))
                {
                    return;
                }
                const gateKey = `attr:${owner.id || 'player'}:${attrDef.id}:${rule.id || index}`;
                if (!checkAndConsumeGate(ctx, gateKey, rule.limit))
                {
                    return;
                }
                const actionList = Array.isArray(rule.do)
                    ? rule.do
                    : (rule.do ? [rule.do] : []);
                for (const action of actionList)
                {
                    if (!action || typeof action !== 'object')
                    {
                        continue;
                    }
                    const amount = resolveAmount(action, attrValue);
                    const effect = buildEffect(action, amount);
                    if (!effect)
                    {
                        continue;
                    }
                    const eventTarget = event.targetId
                        ? (ctx.enemies || []).find(enemy => enemy.id === event.targetId) || null
                        : null;
                    ctx.enqueue({
                        effect,
                        source: owner,
                        owner,
                        target: eventTarget,
                        meta: {
                            event,
                            skipRatingBonus: true,
                            triggeredBy: {
                                kind: 'attribute',
                                id: attrDef.id,
                                ruleId: rule.id || String(index),
                                label: rule.name || attrDef.label || attrDef.id,
                                ownerId: owner.id ?? null,
                            },
                        },
                    });
                }
            });
        }
    }
}
