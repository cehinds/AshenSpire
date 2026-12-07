// The view-model adapter for the Triggers section: turns each trigger into structured
// WHEN (event), IF (conditions & tag filters), LIMIT (cadence + counts), and DO (effects with
// full op-specific parameter metadata). Reads the record and changes nothing.
import { VOCAB_KINDS, VocabWords } from '../../../../../src/model/ruleVocab.js';
import { StudioText } from '../../../studioText.js';
import { ScoreCardEntry } from '../../cardModel.js';
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import { AttributeEntries, AttributeLabel, CardLabel, StanceEntries, StanceLabel } from '../../dynamicChoices.js';
import { TriggerPreviewSentence } from '../../effectText.js';
import { IsTargetlessOp } from '../../featureDefaults.js';
import { Capitalise } from '../../studioCore.js';
import {
    EffectiveCombatLimit,
    EffectiveTurnLimit,
    EventVocabEntries,
    IfCombinator,
    IfPredicates,
    TagFilterKind,
    TriggerEventPhrase,
    UnwrapPredicate,
} from '../../triggerWords.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { EffectName, StatusName, TargetName } from './effectsViewModel.js';

const { effects, triggersSection } = inspector;
const { cadenceModes, featureSeparator, text } = triggerConfig;
const EFFECT_PREFIX = triggersSection.addPrefixes[0];
const STATUS_PREFIX = triggersSection.addPrefixes[1];
const CHANGE_ATTRIBUTE_OP = 'changeAttribute';
const ENTER_STANCE_OP = 'enterStance';
const STATUS_PARAM_OPS = new Set(['removeStatus', 'buildup']);
const CARD_REF_OPS = new Set(['addCard', 'addBurden', 'castLinkedSpell']);
const CARD_COUNT_OPS = new Set(['addCard', 'addBurden']);
const RANDOM_FLAG_OPS = new Set(['discard', 'exhaust']);
const MOVE_ENGAGEMENT_OP = 'moveEngagement';
const DAMAGE_OP = 'damage';

/** The events the trigger picker offers, as { value, label }, in vocabulary picker order. */
export function TriggerEventChoices()
{
    return EventVocabEntries()
        .filter((entry) => entry.pickerOrder !== undefined)
        .sort((first, second) => first.pickerOrder - second.pickerOrder)
        .map((entry) => (
            {
                value: entry.id,
                label: Capitalise(TriggerEventPhrase(entry.id)),
            }
        ));
}

function signedText(value)
{
    return value > 0
        ? `+${value}`
        : String(value);
}

function countFieldFor(effect)
{
    if (effect.op === effects.statusOp)
    {
        return { field: effects.stacksField, signed: false, rangeKey: 'stacks' };
    }
    if (effect.op === CHANGE_ATTRIBUTE_OP)
    {
        return { field: effects.amountField, signed: true, rangeKey: 'signedAmount' };
    }
    if (CARD_COUNT_OPS.has(effect.op))
    {
        return { field: 'count', signed: false, rangeKey: 'count' };
    }
    if (effect.op === MOVE_ENGAGEMENT_OP)
    {
        return { field: 'bands', signed: true, rangeKey: 'bands' };
    }
    return { field: effects.amountField, signed: false, rangeKey: 'amount' };
}

function countOf(effect)
{
    const { field, signed, rangeKey } = countFieldFor(effect);
    const raw = effect[field];
    if (raw === undefined)
    {
        return null;
    }
    const isNumber = Number.isFinite(raw);
    return {
        field,
        rangeKey,
        signed,
        value: isNumber
            ? raw
            : null,
        text: isNumber && signed
            ? signedText(raw)
            : String(raw),
        editable: isNumber,
    };
}

function featureValueOf(effect)
{
    if (effect.op === effects.statusOp && effect.status)
    {
        return `${STATUS_PREFIX}${effect.status}`;
    }
    return `${EFFECT_PREFIX}${effect.op}`;
}

function effectPart(effect, doIndex)
{
    const isStatus = effect.op === effects.statusOp;
    const hasTarget = effect.target !== undefined || !IsTargetlessOp(effect.op);
    const targetValue = effect.target !== undefined
        ? effect.target
        : (hasTarget ? 'self' : null);
    return {
        doIndex,
        op: effect.op,
        featureValue: featureValueOf(effect),
        id: isStatus
            ? effect.status
            : effect.op,
        isStatus,
        name: isStatus
            ? StatusName(effect.status)
            : EffectName(effect.op),
        count: countOf(effect),
        target: targetValue,
        targetText: targetValue !== null
            ? TargetName(targetValue)
            : text.noArea,
        attribute: effect.op === CHANGE_ATTRIBUTE_OP
            ? (effect.attribute || '')
            : null,
        attributeText: effect.op === CHANGE_ATTRIBUTE_OP
            ? AttributeLabel(effect.attribute)
            : '',
        thisTurn: effect.op === CHANGE_ATTRIBUTE_OP
            ? effect.thisTurn === true
            : null,
        statusParam: STATUS_PARAM_OPS.has(effect.op)
            ? (effect.status || '')
            : null,
        statusParamText: STATUS_PARAM_OPS.has(effect.op) && effect.status
            ? StatusName(effect.status)
            : '',
        stance: effect.op === ENTER_STANCE_OP
            ? (effect.stance || '')
            : null,
        stanceText: effect.op === ENTER_STANCE_OP
            ? StanceLabel(effect.stance)
            : '',
        card: CARD_REF_OPS.has(effect.op)
            ? (effect.card || '')
            : null,
        cardText: CARD_REF_OPS.has(effect.op)
            ? CardLabel(effect.card)
            : '',
        pile: CARD_COUNT_OPS.has(effect.op)
            ? (effect.pile || 'discard')
            : null,
        hits: effect.op === DAMAGE_OP
            ? (Number.isFinite(effect.hits) ? effect.hits : 1)
            : null,
        random: RANDOM_FLAG_OPS.has(effect.op)
            ? Boolean(effect.random)
            : null,
    };
}

// The tag filters among a trigger's conditions, with where each sits in the condition list.
function filtersOf(trigger)
{
    return IfPredicates(trigger)
        .map((predicate, position) =>
        {
            const { negated, inner } = UnwrapPredicate(predicate);
            return {
                position,
                negated,
                kind: TagFilterKind(inner),
                tag: inner?.tag,
            };
        })
        .filter((filter) => filter.kind !== undefined);
}

function conditionLabel(predicate)
{
    if (!predicate || typeof predicate !== 'object')
    {
        return '';
    }
    if (predicate.p === 'cardTypeIs' && predicate.type)
    {
        return `Card is ${Capitalise(predicate.type)}`;
    }
    if (predicate.p === 'hasStatus' && predicate.status)
    {
        const subject = predicate.of === 'target'
            ? 'Target'
            : 'You';
        const minText = Number.isInteger(predicate.atLeast) && predicate.atLeast > 1
            ? ` ≥ ${predicate.atLeast}`
            : '';
        return `${subject} have ${StatusName(predicate.status)}${minText}`;
    }
    if (predicate.p === 'inStance' && predicate.stance)
    {
        return `In ${StanceLabel(predicate.stance)} stance`;
    }
    if (predicate.p === 'hpBelowPct' && Number.isFinite(predicate.pct))
    {
        const subject = predicate.of === 'target'
            ? 'Target'
            : 'Your';
        return `${subject} HP ≤ ${predicate.pct}%`;
    }
    if (predicate.p === 'everyNthCardThisCombat' && Number.isFinite(predicate.n))
    {
        return `Every ${predicate.n} cards played`;
    }
    const vocab = VocabWords(VOCAB_KINDS.conditions, predicate.p);
    return Capitalise(vocab || predicate.p);
}

function conditionsOf(trigger)
{
    return IfPredicates(trigger).map((predicate, position) =>
    {
        const { negated, inner } = UnwrapPredicate(predicate);
        const kind = TagFilterKind(inner);
        return {
            position,
            predicate,
            negated,
            isTagFilter: kind !== undefined,
            kind: kind ?? null,
            tag: inner?.tag ?? null,
            label: kind !== undefined
                ? inner.tag
                : conditionLabel(inner),
        };
    });
}

function limitOf(trigger)
{
    const combatLimit = EffectiveCombatLimit(trigger);
    const turnLimit = EffectiveTurnLimit(trigger);
    if (combatLimit !== null && turnLimit !== null)
    {
        if (combatLimit <= turnLimit)
        {
            return {
                mode: cadenceModes.perCombat,
                perTurn: null,
                perCombat: combatLimit,
            };
        }
        return {
            mode: cadenceModes.both,
            perTurn: turnLimit,
            perCombat: combatLimit,
        };
    }
    if (combatLimit !== null)
    {
        return {
            mode: cadenceModes.perCombat,
            perTurn: null,
            perCombat: combatLimit,
        };
    }
    if (turnLimit !== null)
    {
        return {
            mode: cadenceModes.perTurn,
            perTurn: turnLimit,
            perCombat: null,
        };
    }
    return {
        mode: cadenceModes.unlimited,
        perTurn: null,
        perCombat: null,
    };
}

function advancedOf(trigger)
{
    const hasChance = Number.isFinite(trigger.chance) && trigger.chance >= 0 && trigger.chance < 1;
    const chancePct = hasChance
        ? Math.round(trigger.chance * 100)
        : 100;
    const limitPerAction = Number.isInteger(trigger.limitPerAction) && trigger.limitPerAction >= 1
        ? trigger.limitPerAction
        : null;
    const priority = Number.isInteger(trigger.priority) && trigger.priority !== 0
        ? trigger.priority
        : 0;
    return {
        chancePct,
        limitPerAction,
        priority,
        hasAny: hasChance || limitPerAction !== null || priority !== 0,
    };
}

function triggerCpDelta(def, index)
{
    if (!def?.id || !Array.isArray(def.triggers))
    {
        return null;
    }
    try
    {
        const withAll = ScoreCardEntry(def)?.cp;
        const withoutOne = ScoreCardEntry({
            ...def,
            triggers: def.triggers.filter((own, at) => at !== index),
        })?.cp;
        if (!Number.isFinite(withAll) || !Number.isFinite(withoutOne))
        {
            return null;
        }
        return Math.round(withAll - withoutOne);
    }
    catch
    {
        return null;
    }
}

const UNTARGETED_EVENTS = new Set(triggersSection.untargetedEvents);
const { warningConfig } = triggersSection;

function warningWords(key, tokens)
{
    return StudioText(`${triggersSection.textPath}.warnings.${key}`, tokens);
}

function warningsOf(trigger)
{
    const warnings = [];
    const effectsList = trigger.do || [];
    const { codes, actions } = warningConfig;
    if (!effectsList.length)
    {
        warnings.push({
            code: codes.emptyEffects,
            message: warningWords('emptyEffects'),
            fixLabel: warningWords('emptyEffectsFix'),
            fix: {
                action: actions.addEffect,
                featureValue: warningConfig.defaultEffect,
            },
        });
    }
    const attributes = AttributeEntries();
    const attrIds = new Set(attributes.map((entry) => entry.id));
    const stances = StanceEntries();
    const stanceIds = new Set(stances.map((entry) => entry.id));
    effectsList.forEach((effect, doIndex) =>
    {
        if (UNTARGETED_EVENTS.has(trigger.on) && effect.target === warningConfig.enemyTarget)
        {
            warnings.push({
                code: codes.untargetedEnemy,
                message: warningWords('untargetedEnemy'),
                fixLabel: warningWords('untargetedEnemyFix'),
                fix: {
                    action: actions.setTarget,
                    doIndex,
                    target: warningConfig.fallbackEnemyTarget,
                },
            });
        }
        if (effect.op === CHANGE_ATTRIBUTE_OP && (!effect.attribute || !attrIds.has(effect.attribute)))
        {
            const firstAttr = attributes[0];
            warnings.push({
                code: codes.missingAttribute,
                message: effect.attribute
                    ? warningWords('missingAttribute', { name: effect.attribute })
                    : warningWords('missingAttributeEmpty'),
                fixLabel: firstAttr
                    ? warningWords('missingAttributeFix', { name: firstAttr.label || firstAttr.id })
                    : null,
                fix: firstAttr
                    ? {
                        action: actions.setField,
                        doIndex,
                        field: warningConfig.attributeField,
                        value: firstAttr.id,
                    }
                    : null,
            });
        }
        if (effect.op === ENTER_STANCE_OP && (!effect.stance || !stanceIds.has(effect.stance)))
        {
            const firstStance = stances[0];
            warnings.push({
                code: codes.missingStance,
                message: effect.stance
                    ? warningWords('missingStance', { name: effect.stance })
                    : warningWords('missingStanceEmpty'),
                fixLabel: firstStance
                    ? warningWords('missingStanceFix', { name: firstStance.name || firstStance.id })
                    : null,
                fix: firstStance
                    ? {
                        action: actions.setField,
                        doIndex,
                        field: warningConfig.stanceField,
                        value: firstStance.id,
                    }
                    : null,
            });
        }
    });
    return warnings;
}

function rowOf(def, trigger, index)
{
    const limit = limitOf(trigger);
    return {
        index,
        eventId: trigger.on,
        eventText: Capitalise(TriggerEventPhrase(trigger.on)),
        effects: (trigger.do || []).map(effectPart),
        filters: filtersOf(trigger),
        conditions: conditionsOf(trigger),
        combinator: IfCombinator(trigger),
        limit,
        advanced: advancedOf(trigger),
        warnings: warningsOf(trigger),
        cpDelta: triggerCpDelta(def, index),
        previewText: TriggerPreviewSentence(def, trigger),
        once: limit.mode === cadenceModes.perCombat && limit.perCombat === 1,
        perTurn: limit.perTurn !== null,
    };
}

/** One structured view-model row per trigger the record carries; none for no record. */
export function TriggerRows(def)
{
    return (def?.triggers || []).map((trigger, index) => rowOf(def, trigger, index));
}
