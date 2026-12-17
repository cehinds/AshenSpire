// src/engine/attributeTriggers.js — runtime evaluator for attribute-attached triggered rules
// (`WHEN` -> `IF` -> `LIMIT / ODDS` -> `DO`). Headless, deterministic, enqueues standard opcodes.
import { ActiveAttributes } from '../model/attributeCatalog.js';
import { AttributeTriggerEvents } from '../model/attributeTriggerEvents.js';
import {
    ActionFormulaVocab,
    EvaluateActionFormula,
    IsStatFormula,
    RawEffectQuantity,
} from '../model/actionFormula.js';
import { ApplyRounding, EvaluateFormula } from '../model/formulaEngine.js';
import {
    ActionAmountParts,
    IsRawEffectAction,
    RuleLimitEntries,
    RuleOddsChances,
    RuleWhenNames,
    SplitCondition,
} from '../model/triggerRuleForms.js';
import * as Triggers from './triggers.js';
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';

const {
    numbers: TRIG_NUMS,
    flags: TRIG_FLAGS,
    emptyString: EMPTY_STR,
    objectType: OBJECT_TYPE,
    stringType: STRING_TYPE,
    predicateKey: { key: PREDICATE_KEY },
    formulas: TRIG_FORMULAS,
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
    limits: LIMITS,
} = attributeTriggersConfig;

const { zero: ZERO, one: ONE, unsetTurn: UNSET_TURN } = TRIG_NUMS;
const { yes: YES, no: NO } = TRIG_FLAGS;

function liveAttrValue(entity, id)
{
    const value = Number(entity?.attributes?.[id]);
    return Number.isFinite(value) ? value : ZERO;
}

// Combat keeps the player's level on the combat, not the entity, so formulas read it from there.
function pricedOwner(ctx, owner)
{
    const combatLevel = ctx?.characterLevel;
    const needsLevel = owner?.kind === SOURCE_KINDS.player
        && !Number.isInteger(owner.level)
        && Number.isInteger(combatLevel);
    return needsLevel
        ? {
            ...owner,
            level: combatLevel,
        }
        : owner;
}

export const ATTRIBUTE_TRIGGER_EVENTS = Object.freeze(AttributeTriggerEvents());

export const ATTRIBUTE_TRIGGER_OPS = Object.freeze([
    ...attributeTriggersConfig.ops,
]);

function eventMatchesName(when, eventType)
{
    if (!when || !eventType)
    {
        return NO;
    }
    if (when === eventType)
    {
        return YES;
    }
    const aliases = EVENT_ALIASES[when];
    return Array.isArray(aliases) && aliases.includes(eventType);
}

// A `when` is one event name or { any: [names] }; events are instants, so there is no all.
function eventMatchesWhen(when, eventType)
{
    return RuleWhenNames(when).some(name => eventMatchesName(name, eventType));
}

function normalizeCardType(card, event)
{
    return String(
        event?.cardType
        || card?.type
        || EMPTY_STR,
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
        return YES;
    }
    const isMagicCard = card?.damageSchool === SPELL_DETECTION.magicSchool
        || card?.combatProfile?.camp === spellType
        || Number(card?.manaCost) > ZERO;
    if (isMagicCard)
    {
        return YES;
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
            || String(id || EMPTY_STR).startsWith(SPELL_DETECTION.tagSchoolPrefix);
    });
}

function matchesLeaf(
    condition,
    ctx,
    owner,
    attrValue,
    event,
    card,
)
{
    if (!condition || typeof condition !== OBJECT_TYPE)
    {
        return YES;
    }
    if (Number.isFinite(condition.minAttribute) && attrValue < condition.minAttribute)
    {
        return NO;
    }
    if (Number.isFinite(condition.maxAttribute) && attrValue > condition.maxAttribute)
    {
        return NO;
    }
    if (condition.cardType)
    {
        const wanted = String(condition.cardType).toLowerCase();
        const actual = normalizeCardType(card, event);
        if (wanted === SPELL_DETECTION.typeId)
        {
            if (!cardIsSpell(card, event))
            {
                return NO;
            }
        }
        else if (actual !== wanted)
        {
            return NO;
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
            return NO;
        }
    }
    if (condition.school)
    {
        const school = String(
            card?.combatProfile?.school
            || card?.school
            || card?.damageSchool
            || EMPTY_STR,
        ).toLowerCase();
        if (school !== String(condition.school).toLowerCase())
        {
            return NO;
        }
    }
    if (Number.isFinite(condition.maxHpPct) && owner?.maxHp > ZERO)
    {
        const hpPct = EvaluateFormula(TRIG_FORMULAS.hpPct, {
            hp: owner.hp,
            maxHp: owner.maxHp,
            percentScale: PERCENT_SCALE,
        });
        if (hpPct > condition.maxHpPct)
        {
            return NO;
        }
    }
    if (condition.hasStatus && !(owner?.statuses?.[condition.hasStatus]?.stacks > ZERO))
    {
        return NO;
    }
    return YES;
}

// A leaf naming a shared predicate reads the event like a relic's trigger does; any other
// leaf is one of the attribute's own flat checks.
function leafHolds(
    leaf,
    ctx,
    owner,
    attrValue,
    event,
    card,
)
{
    if (typeof leaf[PREDICATE_KEY] === STRING_TYPE)
    {
        // The event carries the play's ordinals, which card-play predicates read as meta.
        return Triggers.evalPredicate(ctx, leaf, {
            owner,
            target: Triggers.ResolveEventEntity(ctx, event),
            event,
            meta: event,
        });
    }
    return matchesLeaf(leaf, ctx, owner, attrValue, event, card);
}

// An `if` node is a flat leaf object, or all / any / not around nodes; keys beside a nesting
// word are a leaf too, and every part must hold.
function matchesCondition(
    condition,
    ctx,
    owner,
    attrValue,
    event,
    card,
)
{
    if (!condition || typeof condition !== OBJECT_TYPE)
    {
        return YES;
    }
    const {
        allParts,
        anyParts,
        notPart,
        leaf,
    } = SplitCondition(condition);
    const holds = part => matchesCondition(part, ctx, owner, attrValue, event, card);
    const checks = [];
    if (Array.isArray(allParts))
    {
        checks.push(allParts.every(holds));
    }
    if (Array.isArray(anyParts))
    {
        checks.push(anyParts.some(holds));
    }
    if (notPart !== undefined)
    {
        checks.push(!holds(notPart));
    }
    if (Object.keys(leaf).length > ZERO)
    {
        checks.push(leafHolds(leaf, ctx, owner, attrValue, event, card));
    }
    return checks.every(Boolean);
}

function readTriggerGate(ctx, gateKey)
{
    if (ctx.triggerState instanceof Map)
    {
        let st = ctx.triggerState.get(gateKey);
        if (!st)
        {
            st = {
                fires: ZERO,
                turn: UNSET_TURN,
                turnFires: ZERO,
            };
            ctx.triggerState.set(gateKey, st);
        }
        return st;
    }
    ctx.triggerState ||= {};
    ctx.triggerState[gateKey] ||= {
        fires: ZERO,
        turn: UNSET_TURN,
        turnFires: ZERO,
    };
    return ctx.triggerState[gateKey];
}

// Every entry must have room; the counters move only when all of them do.
function checkAndConsumeGate(ctx, gateKey, entries)
{
    if (entries.length === ZERO)
    {
        return YES;
    }
    const state = readTriggerGate(ctx, gateKey);
    const currentTurn = Number.isInteger(ctx.turn)
        ? ctx.turn
        : ZERO;
    if (state.turn !== currentTurn)
    {
        state.turn = currentTurn;
        state.turnFires = ZERO;
    }
    const hasRoom = entries.every(entry => state[LIMITS.counters[entry.per]] < entry.max);
    if (!hasRoom)
    {
        return NO;
    }
    state.fires += ONE;
    state.turnFires += ONE;
    return YES;
}

function rollPasses(ctx, chance)
{
    if (chance >= PERCENT_SCALE)
    {
        return YES;
    }
    if (chance <= ZERO)
    {
        return NO;
    }
    // A partial chance rolls only on the run's seeded rng, so replays match; without one it misses.
    const canRoll = typeof ctx?.rng?.float === 'function';
    if (!canRoll)
    {
        return NO;
    }
    const sample = ctx.rng.float(TRIGGER_RNG_STREAM);
    return sample * PERCENT_SCALE < chance;
}

// Every roll must pass, in order; the first miss stops the rolling.
function passesOdds(ctx, odds)
{
    return RuleOddsChances(odds).every(chance => rollPasses(ctx, chance));
}

// A stat-row formula is priced like a passive stat; an engine spec keeps the old arithmetic.
function resolveStatFormulaAmount(action, owner, vocab)
{
    return EvaluateActionFormula(action.formula, owner, vocab, action.rounding);
}

function resolveAmount(action, attrValue, owner, vocab)
{
    if (IsStatFormula(action.formula))
    {
        return resolveStatFormulaAmount(action, owner, vocab);
    }
    const {
        scaleByAttribute,
        scale,
        flat,
    } = ActionAmountParts(action);
    const formulaSpec = action.formula || TRIG_FORMULAS.defaultAmount;
    const raw = EvaluateFormula(formulaSpec, {
        attrValue,
        scale,
        flat,
        scaleByAttribute,
    });
    const rounding = action.rounding || DEFAULT_ROUNDING;
    return ApplyRounding(raw, rounding);
}

function buildEffect(action, amount)
{
    const op = OP_ALIASES[action.op] || action.op;
    const target = action.target || DEFAULT_TARGET;
    if (AMOUNT_OPS.includes(op))
    {
        if (amount <= ZERO)
        {
            return null;
        }
        const skipBonus = SKIP_RATING_BONUS_OPS.includes(op)
            ? { skipRatingBonus: YES }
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
        if (amount <= ZERO)
        {
            return null;
        }
        return {
            op: OP_NAMES.draw,
            target: DEFAULT_TARGET,
            amount,
        };
    }
    if (op === OP_NAMES.applyStatus && action.status && amount > ZERO)
    {
        return {
            op: OP_NAMES.applyStatus,
            target,
            status: action.status,
            stacks: amount,
        };
    }
    if (op === OP_NAMES.changeAttribute && action.attribute && amount !== ZERO)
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

/**
 * The amount one do entry gives, as combat prices it: a raw effect gives its own quantity; any
 * other entry is a stat-row formula, an engine formula or the old scale and flat form.
 */
export function ActionAmount(action, attrValue, owner, vocab)
{
    if (IsRawEffectAction(action))
    {
        return RawEffectQuantity(action);
    }
    return resolveAmount(action, attrValue, owner, vocab);
}

// A raw effect object of the game's grammar goes to the queue as written.
function effectOfAction(
    action,
    attrValue,
    owner,
    vocab,
)
{
    if (IsRawEffectAction(action))
    {
        return { ...action };
    }
    return buildEffect(action, resolveAmount(action, attrValue, owner, vocab));
}

/** Returns true if any active attribute has an enabled triggered rule listening for `eventType`. */
export function HasAttributeTriggersForEvent(ctx, eventType)
{
    const defs = ActiveAttributes(ctx?.registries);
    return defs.some(attrDef =>
        Array.isArray(attrDef.triggeredRules)
        && attrDef.triggeredRules.some(rule =>
            rule && rule.enabled !== NO && eventMatchesWhen(rule.when, eventType)));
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
        && owners.length > ZERO
        && typeof ctx.enqueue === 'function';
    if (!canEnqueue)
    {
        return;
    }
    const defs = ActiveAttributes(ctx.registries);
    const activeRules = defs.filter(attrDef =>
        Array.isArray(attrDef.triggeredRules) && attrDef.triggeredRules.length > ZERO);
    if (activeRules.length === ZERO)
    {
        return;
    }
    const formulaVocab = ActionFormulaVocab(defs);
    const resolvedCard = card || (event.cardId && ctx.registries?.cards?.has?.(event.cardId)
        ? ctx.registries.cards.get(event.cardId)
        : null);
    for (const owner of owners)
    {
        if (!owner || owner.alive === NO)
        {
            continue;
        }
        for (const attrDef of activeRules)
        {
            const attrValue = liveAttrValue(owner, attrDef.id);
            attrDef.triggeredRules.forEach((rule, index) =>
            {
                if (!rule || rule.enabled === NO || !eventMatchesWhen(rule.when, event.type))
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
                if (!checkAndConsumeGate(ctx, gateKey, RuleLimitEntries(rule)))
                {
                    return;
                }
                const actionList = Array.isArray(rule.do)
                    ? rule.do
                    : (rule.do ? [rule.do] : []);
                for (const action of actionList)
                {
                    if (!action || typeof action !== OBJECT_TYPE)
                    {
                        continue;
                    }
                    const effect = effectOfAction(
                        action,
                        attrValue,
                        pricedOwner(ctx, owner),
                        formulaVocab,
                    );
                    if (!effect)
                    {
                        continue;
                    }
                    const eventTarget = Triggers.ResolveEventEntity(ctx, event);
                    ctx.enqueue({
                        effect,
                        source: owner,
                        owner,
                        target: eventTarget,
                        meta: {
                            event,
                            skipRatingBonus: YES,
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
