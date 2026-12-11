// The view-model adapter for the Triggers section: turns each trigger into structured
// WHEN (event), IF (conditions & tag filters), LIMIT (cadence + counts), and DO (effects with
// full op-specific parameter metadata). Reads the record and changes nothing.
import { StudioText } from '../../../studioText.js';
import { ScoreCardEntry } from '../../cardModel.js';
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import {
    AttributeEntries,
    AttributeLabel,
    CardLabel,
    CombatStanceLabel,
    StanceEntries,
    StanceLabel,
} from '../../dynamicChoices.js';
import { TriggerPreviewSentence } from '../../effectText.js';
import { CatalogueSummary } from './triggerConditionCatalogue.js';
import { IsTargetDropped, IsTargetlessOp } from '../../featureDefaults.js';
import { Capitalise } from '../../studioCore.js';
import {
    ConditionVocabWords,
    EffectiveCombatLimit,
    EffectiveTurnLimit,
    EventVocabEntries,
    IfCombinator,
    IfPredicates,
    TagFilterKind,
    TriggerEventPhrase,
    UnwrapPredicate,
} from '../../triggerWords.js';
import { TriggerEffectRows } from '../../../engineAdapter.js';
import {
    OffFeatureKinds,
    WithoutOffFeature,
} from '../../features/offFeatureFilter.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import {
    EffectName,
    StatusName,
    TargetName,
} from './effectsViewModel.js';

const { effects, triggersSection } = inspector;
const {
    fields: effectFields,
    defaults: effectDefaults,
    opGroups,
    exhaustModes,
} = effects;
const {
    conditionPredicates,
    glyphs: triggerGlyphs,
    conditionRanges,
    warningConfig,
    chipLabelIds,
    chipUiIds,
    wordIds: triggerWordIds,
    subPaths,
    pathSeparator,
    summaryListJoin,
} = triggersSection;
const {
    cadenceModes,
    text,
    advanced,
} = triggerConfig;
const EFFECT_PREFIX = triggersSection.addPrefixes[0];
const STATUS_PREFIX = triggersSection.addPrefixes[1];
const CHANGE_ATTRIBUTE_OP = opGroups.changeAttribute;
const MODIFIER_OP = opGroups.modifier;
const MODIFIER_ATTRIBUTE_TARGET = opGroups.modifierAttributeTarget;
const ENTER_STANCE_OP = opGroups.enterStance;
const STATUS_PARAM_OPS = new Set(opGroups.statusParam);
const CARD_REF_OPS = new Set(opGroups.cardRef);
const CARD_COUNT_OPS = new Set(opGroups.cardCount);
const RANDOM_FLAG_OPS = new Set(opGroups.randomFlag);
const MOVE_ENGAGEMENT_OP = opGroups.moveEngagement;
const DAMAGE_OP = opGroups.damage;
const EXHAUST_OP = opGroups.exhaust;
const EXHAUST_SELF_KEY = opGroups.exhaustSelfKey;
const FULL_CHANCE_PCT = advanced.chance.fullPct;
const CHANCE_FULL_RATIO = 1;
const MIN_STACKS_DEFAULT = conditionRanges.minStacks.default;
const UNTARGETED_EVENTS = new Set(triggersSection.untargetedEvents);
const OBJECT_TYPE = text.types.object;
const COMPOSE = triggersSection.compose;
const COMPOSE_ARGUMENTS = new Map(
    TriggerEffectRows()
        .filter((entry) => COMPOSE.ops.includes(entry.id))
        .map((entry) => [entry.id, entry.arguments]),
);
const NO_ITEMS = [];

/** The events the trigger picker offers, as { value, label }, in vocabulary picker order. */
export function TriggerEventChoices()
{
    const offered = EventVocabEntries()
        .filter((entry) => entry.pickerOrder !== undefined);
    const shown = WithoutOffFeature(
        offered,
        OffFeatureKinds.events,
        (entry) => entry.id,
    );

    return [...shown]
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
        ? `${triggerGlyphs.plus}${value}`
        : String(value);
}

function countFieldFor(effect)
{
    const composeCount = COMPOSE.countFields[effect.op];
    if (composeCount)
    {
        return { field: composeCount, signed: false, rangeKey: composeCount };
    }
    if (effect.op === effects.statusOp)
    {
        return { field: effects.stacksField, signed: false, rangeKey: effects.stacksField };
    }
    if (effect.op === CHANGE_ATTRIBUTE_OP)
    {
        return { field: effects.amountField, signed: true, rangeKey: effectFields.signedAmount };
    }
    if (CARD_COUNT_OPS.has(effect.op))
    {
        return { field: effectFields.count, signed: false, rangeKey: effectFields.count };
    }
    if (effect.op === MOVE_ENGAGEMENT_OP)
    {
        return { field: effectFields.bands, signed: true, rangeKey: effectFields.bands };
    }
    const opRangeKey = triggersSection.ranges.amountRangeByOp[effect.op];
    if (opRangeKey)
    {
        return { field: effects.amountField, signed: true, rangeKey: opRangeKey };
    }
    return { field: effects.amountField, signed: false, rangeKey: effects.amountField };
}

function takesAttribute(effect)
{
    return effect.op === CHANGE_ATTRIBUTE_OP
        || (effect.op === MODIFIER_OP && effect.modifies === MODIFIER_ATTRIBUTE_TARGET);
}

function countOf(effect)
{
    const {
        field,
        signed,
        rangeKey,
    } = countFieldFor(effect);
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
        raw,
        editable: isNumber,
    };
}

function featureValueOf(effect)
{
    if (effect.op === effects.statusOp && effect.status)
    {
        return `${STATUS_PREFIX}${effect.status}`;
    }
    if (effect.op === EXHAUST_OP && effect.self === true)
    {
        return `${EFFECT_PREFIX}${EXHAUST_SELF_KEY}`;
    }
    return `${EFFECT_PREFIX}${effect.op}`;
}

function exhaustModeOf(effect)
{
    if (effect.op !== EXHAUST_OP)
    {
        return null;
    }
    if (effect.self === true)
    {
        return exhaustModes.self;
    }
    return effect.random === true
        ? exhaustModes.random
        : exhaustModes.hand;
}

export function ComposeWord(wordId, wordTokens)
{
    return StudioText(
        [triggersSection.textPath, COMPOSE.textPath, wordId].join(pathSeparator),
        wordTokens,
    );
}

function pathOf(parentPath, position)
{
    return parentPath === undefined
        ? position
        : [parentPath, position].join(pathSeparator);
}

function argumentsOfType(effect, type)
{
    return (COMPOSE_ARGUMENTS.get(effect.op) ?? NO_ITEMS)
        .filter((argument) => argument.type === type && argument.name !== COMPOSE.ifField);
}

function partsOf(list, parentPath)
{
    return list.map((effect, position) => effectPart(
        effect,
        pathOf(parentPath, position),
        {
            position,
            siblings: list.length,
        },
    ));
}

function childList(effect, doIndex, key, label, list)
{
    const listPath = [doIndex, ...key].join(pathSeparator);
    return {
        listPath,
        label,
        parts: partsOf(list ?? NO_ITEMS, listPath),
    };
}

function optionChildren(effect, doIndex)
{
    return (effect[COMPOSE.optionsField] ?? NO_ITEMS).map((option, at) => childList(
        effect,
        doIndex,
        [COMPOSE.optionsField, at, COMPOSE.listField],
        option[COMPOSE.optionNameField] ?? option[COMPOSE.optionIdField],
        option[COMPOSE.listField],
    ));
}

// The lists of effects a combining effect holds: its own named lists, or one per option.
function childrenOf(effect, doIndex)
{
    const lists = argumentsOfType(effect, COMPOSE.listType);
    return lists.flatMap((argument) => (
        argument.name === COMPOSE.optionsField
            ? optionChildren(effect, doIndex)
            : [childList(
                effect,
                doIndex,
                [argument.name],
                ComposeWord(COMPOSE.listWords[argument.name]),
                effect[argument.name],
            )]
    ));
}

function conditionFieldsOf(effect)
{
    return argumentsOfType(effect, COMPOSE.conditionType).map((argument) => (
        {
            field: argument.name,
            required: argument.required,
            label: ComposeWord(COMPOSE.conditionWords[argument.name]),
            predicate: effect[argument.name] ?? null,
            text: effect[argument.name]
                ? conditionLabel(effect[argument.name])
                : ComposeWord(COMPOSE.noCondition),
        }
    ));
}

function effectPart(effect, doIndex, place = {})
{
    const isStatus = effect.op === effects.statusOp;
    const isExhaustSelf = effect.op === EXHAUST_OP && effect.self === true;
    const hasTarget = !IsTargetDropped(effect.op)
        && (effect.target !== undefined || !IsTargetlessOp(effect.op));
    const fallbackTarget = hasTarget
        ? effectDefaults.target
        : null;
    const targetValue = hasTarget && effect.target !== undefined
        ? effect.target
        : fallbackTarget;
    const hitsValue = Number.isFinite(effect.hits)
        ? effect.hits
        : effectDefaults.hits;
    return {
        doIndex,
        position: place.position ?? doIndex,
        siblings: place.siblings,
        children: childrenOf(effect, doIndex),
        conditions: conditionFieldsOf(effect),
        over: effect.op === COMPOSE.overOp
            ? (effect[COMPOSE.overField] ?? '')
            : null,
        overText: effect.op === COMPOSE.overOp
            ? ComposeWord([COMPOSE.sourceWords, effect[COMPOSE.overField]].join(pathSeparator))
            : '',
        op: effect.op,
        featureValue: featureValueOf(effect),
        id: isStatus
            ? effect.status
            : (isExhaustSelf
                ? EXHAUST_SELF_KEY
                : effect.op),
        isStatus,
        name: isStatus
            ? StatusName(effect.status)
            : (isExhaustSelf
                ? EffectName(EXHAUST_SELF_KEY)
                : EffectName(effect.op)),
        count: isExhaustSelf
            ? null
            : countOf(effect),
        target: targetValue,
        targetText: targetValue !== null
            ? TargetName(targetValue)
            : text.noArea,
        attribute: takesAttribute(effect)
            ? (effect.attribute || '')
            : null,
        attributeText: takesAttribute(effect)
            ? AttributeLabel(effect.attribute)
            : '',
        modifies: effect.op === MODIFIER_OP
            ? (effect.modifies || '')
            : null,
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
            ? (effect.pile || effectDefaults.pile)
            : null,
        hits: effect.op === DAMAGE_OP
            ? hitsValue
            : null,
        exhaustMode: exhaustModeOf(effect),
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

function chipLabelWord(key, tokens)
{
    const fullKey = [
        triggersSection.textPath,
        subPaths.chipLabels,
        key,
    ].join(pathSeparator);
    return StudioText(fullKey, tokens);
}

function conditionLabel(predicate)
{
    if (!predicate || typeof predicate !== OBJECT_TYPE)
    {
        return text.noArea;
    }
    if (predicate.p === conditionPredicates.cardTypeIs && predicate.type)
    {
        return chipLabelWord(chipLabelIds.cardIs, { type: Capitalise(predicate.type) });
    }
    if (predicate.p === conditionPredicates.hasStatus && predicate.status)
    {
        const min = Number.isInteger(predicate.atLeast) && predicate.atLeast > MIN_STACKS_DEFAULT
            ? chipLabelWord(chipLabelIds.statusMinSuffix, { count: predicate.atLeast })
            : text.noArea;
        const key = predicate.of === conditionPredicates.target
            ? chipLabelIds.targetHasStatus
            : chipLabelIds.ownerHasStatus;
        return chipLabelWord(key, {
            status: StatusName(predicate.status),
            min,
        });
    }
    if (predicate.p === conditionPredicates.inStance && predicate.stance)
    {
        return chipLabelWord(
            chipLabelIds.inStance,
            { stance: CombatStanceLabel(predicate.stance) },
        );
    }
    if (predicate.p === conditionPredicates.hpBelowPct && Number.isFinite(predicate.pct))
    {
        const key = predicate.of === conditionPredicates.target
            ? chipLabelIds.targetHpBelow
            : chipLabelIds.ownerHpBelow;
        return chipLabelWord(key, { pct: predicate.pct });
    }
    if (predicate.p === conditionPredicates.everyNthCardThisCombat && Number.isFinite(predicate.n))
    {
        return chipLabelWord(chipLabelIds.everyNth, { n: predicate.n });
    }
    const catalogueSummary = CatalogueSummary(predicate);
    if (catalogueSummary)
    {
        return catalogueSummary;
    }
    const vocab = ConditionVocabWords(predicate.p);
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
    const hasChance = Number.isFinite(trigger.chance)
        && trigger.chance >= 0
        && trigger.chance < CHANCE_FULL_RATIO;
    const chancePct = hasChance
        ? Math.round(trigger.chance * FULL_CHANCE_PCT)
        : FULL_CHANCE_PCT;
    const limitPerAction = Number.isInteger(trigger.limitPerAction) && trigger.limitPerAction >= 1
        ? trigger.limitPerAction
        : null;
    const priority = Number.isInteger(trigger.priority) && trigger.priority !== 0
        ? trigger.priority
        : 0;
    const highlight = trigger[advanced.fields.highlight] === true;
    const name = trigger[advanced.fields.name] ?? '';
    const textTemplate = trigger[advanced.fields.textTemplate] ?? '';
    return {
        name,
        textTemplate,
        chancePct,
        limitPerAction,
        priority,
        highlight,
        hasAny: hasChance || limitPerAction !== null || priority !== 0 || highlight
            || Boolean(name) || Boolean(textTemplate),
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

function warningWords(key, tokens)
{
    const fullKey = [
        triggersSection.textPath,
        subPaths.warnings,
        key,
    ].join(pathSeparator);
    return StudioText(fullKey, tokens);
}

function warningsOf(trigger)
{
    const warnings = [];
    const effectsList = trigger.do || [];
    const {
        codes,
        actions,
        wordIds: warnWords,
    } = warningConfig;
    if (!effectsList.length)
    {
        warnings.push({
            code: codes.emptyEffects,
            message: warningWords(warnWords.emptyEffects),
            fixLabel: warningWords(warnWords.emptyEffectsFix),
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
                message: warningWords(warnWords.untargetedEnemy),
                fixLabel: warningWords(warnWords.untargetedEnemyFix),
                fix: {
                    action: actions.setTarget,
                    doIndex,
                    target: warningConfig.fallbackEnemyTarget,
                },
            });
        }
        const isMissingAttr = effect.op === CHANGE_ATTRIBUTE_OP
            && (!effect.attribute || !attrIds.has(effect.attribute));
        if (isMissingAttr)
        {
            const firstAttr = attributes[0];
            const firstAttrName = firstAttr?.label || firstAttr?.id;
            warnings.push({
                code: codes.missingAttribute,
                message: effect.attribute
                    ? warningWords(warnWords.missingAttribute, { name: effect.attribute })
                    : warningWords(warnWords.missingAttributeEmpty),
                fixLabel: firstAttr
                    ? warningWords(warnWords.missingAttributeFix, { name: firstAttrName })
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
        const isMissingStance = effect.op === ENTER_STANCE_OP
            && (!effect.stance || !stanceIds.has(effect.stance));
        if (isMissingStance)
        {
            const firstStance = stances[0];
            const firstStanceName = firstStance?.name || firstStance?.id;
            warnings.push({
                code: codes.missingStance,
                message: effect.stance
                    ? warningWords(warnWords.missingStance, { name: effect.stance })
                    : warningWords(warnWords.missingStanceEmpty),
                fixLabel: firstStance
                    ? warningWords(warnWords.missingStanceFix, { name: firstStanceName })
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
        effects: partsOf(trigger.do || [], undefined),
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

function triggerSummaryWord(wordId, wordTokens)
{
    const fullKey = [
        triggersSection.textPath,
        wordId,
    ].join(pathSeparator);
    return StudioText(fullKey, wordTokens);
}

function triggerConditionSummary(row)
{
    const parts = [row.eventText];
    if (row.conditions?.length)
    {
        const notPrefix = StudioText([
            triggersSection.textPath,
            subPaths.chipUi,
            chipUiIds.notLabel,
        ].join(pathSeparator));
        const labels = row.conditions.map((item) => (
            item.negated
                ? `${notPrefix}${effects.stepper.space}${item.label}`
                : item.label
        ));
        parts.push(labels.join(summaryListJoin));
    }
    const { mode, perTurn, perCombat } = row.limit;
    if (mode === cadenceModes.perTurn)
    {
        parts.push(triggerSummaryWord(triggerWordIds.summaryPerTurn, { count: perTurn }));
    }
    else if (mode === cadenceModes.perCombat)
    {
        parts.push(triggerSummaryWord(triggerWordIds.summaryPerCombat, { count: perCombat }));
    }
    else if (mode === cadenceModes.both)
    {
        parts.push(triggerSummaryWord(triggerWordIds.summaryBoth, {
            turn: perTurn,
            combat: perCombat,
        }));
    }
    return parts.join(triggerSummaryWord(triggerWordIds.summarySeparator));
}

/** Flat triggered-effect summary rows for the Effects section, synced to each trigger condition. */
export function TriggeredEffectRows(def)
{
    const rows = [];
    for (const trigger of TriggerRows(def))
    {
        const conditionText = triggerConditionSummary(trigger);
        for (const part of trigger.effects)
        {
            rows.push({
                triggerIndex: trigger.index,
                doIndex: part.doIndex,
                op: part.op,
                name: part.name,
                countText: part.count
                    ? part.count.text
                    : '',
                targetText: part.targetText || '',
                conditionText,
                previewText: trigger.previewText || conditionText,
            });
        }
    }
    return rows;
}
