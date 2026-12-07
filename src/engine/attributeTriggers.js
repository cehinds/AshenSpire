// src/engine/attributeTriggers.js — runtime evaluator for attribute-attached triggered rules
// (`WHEN` -> `IF` -> `LIMIT / ODDS` -> `DO`). Headless, deterministic, enqueues standard opcodes.
import { ActiveAttributes } from '../model/attributeCatalog.js';
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';

function liveAttrValue(entity, id)
{
    const value = Number(entity?.attributes?.[id]);
    return Number.isFinite(value) ? value : 0;
}

const {
    percentScale: PERCENT_SCALE,
    rngStream: TRIGGER_RNG_STREAM,
    eventAliases: EVENT_ALIASES,
    opAliases: OP_ALIASES,
    spellDetection: SPELL_DETECTION,
    amountOps: AMOUNT_OPS,
    skipRatingBonusOps: SKIP_RATING_BONUS_OPS,
    opNames: OP_NAMES,
    defaultTarget: DEFAULT_TARGET,
    defaultRounding: DEFAULT_ROUNDING,
    roundingModes: ROUNDING_MODES,
    sourceKinds: SOURCE_KINDS,
    specialEvents: SPECIAL_EVENTS,
    triggerKind: TRIGGER_KIND,
} = attributeTriggersConfig;

export const ATTRIBUTE_TRIGGER_EVENTS = Object.freeze([
    ...attributeTriggersConfig.events,
]);

export const ATTRIBUTE_TRIGGER_OPS = Object.freeze([
    ...attributeTriggersConfig.ops,
]);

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
    const spellType = SPELL_DETECTION.typeId;
    const isSpellType = cardType === spellType
        || event?.abilityKind === spellType
        || card?.abilityKind === spellType;
    if (isSpellType)
    {
        return true;
    }
    const isMagicCard = card?.damageSchool === SPELL_DETECTION.magicSchool
        || card?.combatProfile?.camp === spellType
        || Number(card?.manaCost) > 0;
    if (isMagicCard)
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
        return id === spellType
            || id === SPELL_DETECTION.magicSchool
            || String(id || '').startsWith(SPELL_DETECTION.tagSchoolPrefix);
    });
}

function matchesCondition(
    condition,
    ctx,
    owner,
    attrValue,
    event,
    card,
)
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
        if (wanted === SPELL_DETECTION.typeId)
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
    const rounding = action.rounding || DEFAULT_ROUNDING;
    if (rounding === ROUNDING_MODES.ceil)
    {
        return Math.ceil(raw);
    }
    if (rounding === ROUNDING_MODES.round)
    {
        return Math.round(raw);
    }
    return Math.floor(raw);
}

function buildEffect(action, amount)
{
    const op = OP_ALIASES[action.op] || action.op;
    const target = action.target || DEFAULT_TARGET;
    if (AMOUNT_OPS.includes(op))
    {
        if (amount <= 0)
        {
            return null;
        }
        const skipBonus = SKIP_RATING_BONUS_OPS.includes(op)
            ? { skipRatingBonus: true }
            : {};
        return {
            op,
            target,
            amount,
            ...skipBonus,
        };
    }
    if (op === OP_NAMES.draw)
    {
        if (amount <= 0)
        {
            return null;
        }
        return {
            op: OP_NAMES.draw,
            target: DEFAULT_TARGET,
            amount,
        };
    }
    if (op === OP_NAMES.applyStatus && action.status && amount > 0)
    {
        return {
            op: OP_NAMES.applyStatus,
            target,
            status: action.status,
            stacks: amount,
        };
    }
    if (op === OP_NAMES.changeAttribute && action.attribute && amount !== 0)
    {
        return {
            op: OP_NAMES.changeAttribute,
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
export function ScanAttributeTriggers(
    ctx,
    event,
    owners,
    card = null,
)
{
    const canEnqueue = ctx
        && event
        && Array.isArray(owners)
        && owners.length > 0
        && typeof ctx.enqueue === 'function';
    if (!canEnqueue)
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
                const isEnemyCardOnPlayer = event.sourceKind === SOURCE_KINDS.enemy
                    && owner.kind === SOURCE_KINDS.player
                    && event.type === SPECIAL_EVENTS.cardPlayed;
                if (isEnemyCardOnPlayer)
                {
                    return;
                }
                const isOtherHpLoss = event.type === SPECIAL_EVENTS.hpLost
                    && event.targetId
                    && event.targetId !== owner.id;
                if (isOtherHpLoss)
                {
                    return;
                }
                const matched = matchesCondition(
                    rule.if,
                    ctx,
                    owner,
                    attrValue,
                    event,
                    resolvedCard,
                );
                if (!matched)
                {
                    return;
                }
                if (!passesOdds(ctx, rule.odds))
                {
                    return;
                }
                const ownerKey = owner.id || SOURCE_KINDS.player;
                const gateKey = `attr:${ownerKey}:${attrDef.id}:${rule.id || index}`;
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
                                kind: TRIGGER_KIND,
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
