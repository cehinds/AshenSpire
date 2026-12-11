// src/model/validate/effectGrammar.js — the effect / trigger / predicate / formula grammar checks (SPEC §3.4–§3.6).
// Split out of validate.js; validate.js re-exports the four exported validators, so importers are unchanged.
// Validation rules, closed sets, and message templates live in games/ashenspire/content/effectGrammarConfig.json.

import { ValidateStatOf } from './statOfFormula.js';
import { gameProfileCatalog } from '../../content/generated/gameProfiles.js';
import { ValidateZoneEffect as validateZoneEffect } from '../cardZoneRules.js';
import { validateAttack } from '../combatRules.js';
import {
    OPCODES,
    EFFECT_SPECS,
    TARGETS,
    TRIGGER_EVENTS,
    PREDICATES,
    ABILITY_TURN_METRICS,
    CARD_TYPES,
    PILES,
    PILE_POSITIONS,
} from '../schemas.js';
import { FORMULA_OPS, FORMULA_OF, isFormula } from '../formulas.js';
import { RANGES } from '../combatRanges.js';
import { COMBINE_MODES } from '../modifierStack.js';
import { VOCAB_KINDS, VocabEntries, VocabEntry } from '../ruleVocab.js';
import { MissingRequiredFields } from '../ruleVocabCheck.js';
import { STANCE_CHOICE_SELECTORS } from '../cardChoices.js';
import { effectGrammarConfig } from '../../content/generated/effectGrammarConfig.js';
import { balanceCombatRules } from '../../content/generated/balanceCombatRules.js';
import { describe, isPlainObject } from './shared.js';
import { RefusedChoiceEffect } from './triggerChoices.js';
import { ValidateConditionTree } from './conditionTrees.js';

const {
    commonEffectFields: COMMON_EFFECT_FIELDS,
    zoneEffectOps: ZONE_EFFECT_OPS,
    booleanFieldRules: BOOLEAN_FIELD_RULES,
    enumFieldRules: ENUM_FIELD_RULES,
    exclusiveSelectorRules: EXCLUSIVE_SELECTOR_RULES,
    forbiddenTargetRules: FORBIDDEN_TARGET_RULES,
    chargeFields: CHARGE_FIELDS,
    moveEngagementTargets: MOVE_ENGAGEMENT_TARGETS,
    moveEngagementBands: MOVE_ENGAGEMENT_BANDS,
    numericEffectFields: NUMERIC_EFFECT_FIELDS,
    taggedEffectOps: TAGGED_EFFECT_OPS,
    triggerFields: TRIGGER_FIELDS_LIST,
    triggerFieldRules: TRIGGER_FIELD_RULES,
    defaultPredicateOf: DEFAULT_PREDICATE_OF,
    hasStatusExtraOf: HAS_STATUS_EXTRA_OF,
    turnMetricSnapshots: TURN_METRIC_SNAPSHOTS,
    defaultSnapshots: DEFAULT_SNAPSHOTS,
    tagPlayMetrics: TAG_PLAY_METRICS,
    boundFields: BOUND_FIELDS,
    paidResources: PAID_RESOURCES,
    predicateRules: PREDICATE_RULES,
    formulaFields: FORMULA_FIELDS,
    formulaMetrics: FORMULA_METRICS,
    formulaOfRequiredOps: FORMULA_OF_REQUIRED_OPS,
    formulaArgsOps: FORMULA_ARGS_OPS,
    formulaNumberFieldRules: FORMULA_NUMBER_FIELD_RULES,
    nested: NESTED,
    types: TYPES,
    ops: OPS,
    fields: FIELDS,
    formulaOps: FORMULA_OP_IDS,
    predicates: PRED_IDS,
    bounds: BOUNDS,
    listJoin: LIST_JOIN,
    messages: MESSAGES,
} = effectGrammarConfig;

// The hand-glow flag a trigger may carry is named by the combat rules, not listed here.
const TRIGGER_FIELDS = new Set([
    ...TRIGGER_FIELDS_LIST,
    balanceCombatRules.handGlow.triggerFlag,
]);

function collectConfiguredStanceIds(block, out)
{
    for (const entry of block?.stances || [])
    {
        if (typeof entry?.id === TYPES.string && entry.id)
        {
            out.add(entry.id);
        }
    }
    for (const stanceId of block?.include || [])
    {
        if (typeof stanceId === TYPES.string && stanceId)
        {
            out.add(stanceId);
        }
    }
}

function configuredCombatStanceIds()
{
    const ids = new Set(effectGrammarConfig.builtinStances || []);
    collectConfiguredStanceIds(gameProfileCatalog?.modules?.stances?.defaults?.triangle, ids);
    for (const bundle of Object.values(gameProfileCatalog?.bundles || {}))
    {
        collectConfiguredStanceIds(bundle?.manifest?.modules?.stances?.settings?.triangle, ids);
    }
    return ids;
}

const KNOWN_COMBAT_STANCES = configuredCombatStanceIds();

const ENUM_SOURCES = {
    cardTypes: CARD_TYPES,
    piles: PILES,
    pilePositions: PILE_POSITIONS,
    ranges: RANGES,
    stanceChoiceSelectors: STANCE_CHOICE_SELECTORS,
    combineModes: COMBINE_MODES,
};

function msg(key, tokens = null)
{
    const template = MESSAGES[key];
    if (!tokens)
    {
        return template;
    }
    return template.replace(/\{(\w+)\}/g, (match, name) => (
        Object.hasOwn(tokens, name)
            ? String(tokens[name])
            : match
    ));
}

function resolveAllowedValues(rule)
{
    return rule.source
        ? ENUM_SOURCES[rule.source]
        : rule.values;
}

function applyBooleanFieldRules(eff, p, err)
{
    for (const rule of BOOLEAN_FIELD_RULES)
    {
        if (rule.ops && !rule.ops.includes(eff.op))
        {
            continue;
        }
        if (eff[rule.field] !== undefined && typeof eff[rule.field] !== TYPES.boolean)
        {
            err(`${p}.${rule.field}`, msg(rule.messageKey));
        }
    }
}

function applyEnumFieldRules(eff, p, err)
{
    for (const rule of ENUM_FIELD_RULES)
    {
        if (rule.op !== eff.op)
        {
            continue;
        }
        const value = eff[rule.field];
        if (value === undefined && !rule.required)
        {
            continue;
        }
        const allowed = resolveAllowedValues(rule);
        if (!allowed.includes(value))
        {
            const tokens = {};
            if (rule.valueToken)
            {
                tokens[rule.valueToken] = value;
            }
            if (rule.allowedToken)
            {
                tokens[rule.allowedToken] = allowed.join(LIST_JOIN);
            }
            err(`${p}.${rule.field}`, msg(rule.messageKey, tokens));
        }
    }
}

function applyExclusiveSelectorRules(eff, p, err)
{
    for (const rule of EXCLUSIVE_SELECTOR_RULES)
    {
        if (rule.op !== eff.op)
        {
            continue;
        }
        const hasLeft = rule.leftFields.some(field => eff[field] !== undefined);
        const hasRight = rule.rightFields.some(field => eff[field] !== undefined);
        if (
            rule.rightMustBeTrue
            && eff[rule.rightMustBeTrue] !== undefined
            && eff[rule.rightMustBeTrue] !== true
        )
        {
            err(`${p}.${rule.rightMustBeTrue}`, msg(rule.rightTrueMessageKey));
        }
        if (hasLeft === hasRight)
        {
            err(p, msg(rule.messageKey));
            continue;
        }
        if (
            hasLeft
            && rule.leftStringField
            && typeof eff[rule.leftStringField] !== TYPES.string
        )
        {
            err(`${p}.${rule.leftStringField}`, msg(rule.leftStringMessageKey));
        }
        if (hasRight && rule.rightEnumField)
        {
            const allowed = ENUM_SOURCES[rule.rightEnumSource];
            if (!allowed.includes(eff[rule.rightEnumField]))
            {
                err(
                    `${p}.${rule.rightEnumField}`,
                    msg(rule.rightEnumMessageKey, {
                        allowed: allowed.join(LIST_JOIN),
                    }),
                );
            }
        }
    }
}

function applyForbiddenTargetRules(eff, p, err)
{
    for (const rule of FORBIDDEN_TARGET_RULES)
    {
        if (rule.op === eff.op && rule.forbidden.includes(eff.target))
        {
            err(`${p}.target`, msg(rule.messageKey, { target: eff.target }));
        }
    }
}

// The funded part is a whole number no larger than the restore it comes out of.
function validateFundedPart(effect, path, reportError)
{
    const amountIsNumber = typeof effect.amount === TYPES.number;
    const fundedIsWhole = Number.isInteger(effect.funded) && effect.funded >= BOUNDS.minNonNegative;
    const fundedExceedsAmount = effect.funded > effect.amount;
    if (!fundedIsWhole || !amountIsNumber || fundedExceedsAmount)
    {
        reportError(`${path}.funded`, msg('fundedPart'));
    }
}

function validateGrantCardCharge(eff, p, vctx)
{
    const { err } = vctx;
    if (typeof eff.key !== TYPES.string || !eff.key.trim())
    {
        err(`${p}.key`, msg('chargeKey'));
    }
    if (eff.cardTag !== undefined && !vctx.nodeIds.has(eff.cardTag))
    {
        err(`${p}.cardTag`, msg('unknownCardTag'));
    }
    if (!CHARGE_FIELDS.some(field => eff[field] !== undefined))
    {
        err(p, msg('chargeBonusRequired'));
    }
    for (const field of CHARGE_FIELDS)
    {
        if (eff[field] === undefined)
        {
            continue;
        }
        if (
            typeof eff[field] === TYPES.number
            && (!Number.isInteger(eff[field]) || eff[field] < BOUNDS.minNonNegative)
        )
        {
            err(`${p}.${field}`, msg('nonNegativeInt'));
        }
        else
        {
            validateFormula(eff[field], `${p}.${field}`, vctx);
        }
    }
    if (eff.buildup !== undefined && !vctx.ids.statuses.has(eff.buildupStatus))
    {
        err(`${p}.buildupStatus`, msg('buildupStatus'));
    }
}

function validateEffectTags(eff, p, vctx)
{
    const { err } = vctx;
    if (!Array.isArray(eff.tags) || !eff.tags.length)
    {
        err(`${p}.tags`, msg('tagsNonEmptyArray', { op: eff.op }));
        return;
    }
    for (const tag of eff.tags)
    {
        if (!vctx.tagIds.has(tag))
        {
            err(
                `${p}.tags`,
                msg('unknownEffectTag', {
                    tag,
                    legal: [...vctx.tagIds].join(LIST_JOIN),
                }),
            );
        }
    }
}

function childPath(path, ...parts)
{
    return [path, ...parts].join(NESTED.pathSeparator);
}

function validateOptionList(options, path, vctx)
{
    const { err } = vctx;
    if (!Array.isArray(options) || !options.length)
    {
        err(path, msg(NESTED.messageKeys.optionsNonEmpty));
        return;
    }
    options.forEach((option, index) =>
    {
        const hasName = typeof option?.[NESTED.optionNameField] === TYPES.string;
        const hasId = typeof option?.[NESTED.optionIdField] === TYPES.string;
        if (!hasName || !hasId)
        {
            err(childPath(path, index), msg(NESTED.messageKeys.optionShape));
        }
        validateEffects(
            option?.[NESTED.optionEffectsField],
            childPath(path, index, NESTED.optionEffectsField),
            vctx,
        );
    });
}

// An effect that holds other effects: its lists, its conditions and its options are checked as
// the top-level ones are.
function validateNestedParts(eff, p, vctx)
{
    for (const field of NESTED.effectLists)
    {
        if (eff[field] !== undefined)
        {
            validateEffects(eff[field], childPath(p, field), vctx);
        }
    }
    for (const field of NESTED.predicates)
    {
        if (eff[field] !== undefined)
        {
            validatePredicate(eff[field], childPath(p, field), vctx);
        }
    }
    if (eff[NESTED.optionsField] !== undefined)
    {
        validateOptionList(eff[NESTED.optionsField], childPath(p, NESTED.optionsField), vctx);
    }
}

function validateSingleEffect(eff, p, vctx)
{
    const { err } = vctx;
    if (!isPlainObject(eff))
    {
        err(p, msg('effectMustBeObject', { got: describe(eff) }));
        return;
    }
    if (eff.attack !== undefined)
    {
        try
        {
            validateAttack(eff.attack);
        }
        catch (e)
        {
            err(`${p}.attack`, e.message);
        }
    }
    // Budgeted escape hatch: { script: 'name', ...args } (SPEC §3.1(6)).
    if (typeof eff.script === TYPES.string)
    {
        if (!vctx.ids.scripts.has(eff.script))
        {
            err(`${p}.script`, msg('danglingScript', { script: eff.script }));
        }
        return;
    }
    if (typeof eff.op !== TYPES.string)
    {
        err(p, msg('effectMissingOp'));
        return;
    }
    if (!OPCODES.includes(eff.op))
    {
        err(p, msg('unknownOpcode', { op: eff.op }));
        return;
    }
    const spec = EFFECT_SPECS[eff.op];
    if (ZONE_EFFECT_OPS.includes(eff.op))
    {
        try
        {
            validateZoneEffect(eff);
        }
        catch (error)
        {
            err(p, error.message);
        }
    }
    if (
        eff.op === OPS.modifyCards
        && eff.changes?.hideTurns
        && typeof eff.changes.hideTurns === TYPES.object
    )
    {
        validateFormula(eff.changes.hideTurns, `${p}.changes.hideTurns`, vctx);
    }
    if (
        eff.oncePerTurn !== undefined
        && (typeof eff.oncePerTurn !== TYPES.string || !eff.oncePerTurn.trim())
    )
    {
        err(`${p}.oncePerTurn`, msg('oncePerTurnMarker'));
    }
    applyBooleanFieldRules(eff, p, err);
    applyEnumFieldRules(eff, p, err);
    if (eff.op === OPS.discard && eff.choose && eff.random)
    {
        err(p, msg('discardChooseRandom'));
    }
    if (eff.op === OPS.grantCardCharge)
    {
        validateGrantCardCharge(eff, p, vctx);
    }
    const allowed = new Set([...COMMON_EFFECT_FIELDS, ...spec.allowed]);
    for (const key of Object.keys(eff))
    {
        if (!allowed.has(key))
        {
            err(`${p}.${key}`, msg('unknownEffectField', { key, op: eff.op }));
        }
    }
    for (const req of spec.required)
    {
        if (eff[req] === undefined)
        {
            err(p, msg('missingRequiredField', { op: eff.op, req }));
        }
    }
    if (
        eff.target !== undefined
        && !TARGETS.includes(eff.target)
        && !(eff.op === OPS.moveEngagement && eff.target === FIELDS.pendingAttacker)
    )
    {
        err(
            `${p}.target`,
            msg('unknownTarget', {
                target: eff.target,
                allowed: TARGETS.join(LIST_JOIN),
            }),
        );
    }
    if (
        eff.op === OPS.moveEngagement
        && (!MOVE_ENGAGEMENT_TARGETS.includes(eff.target)
            || !MOVE_ENGAGEMENT_BANDS.includes(eff.bands))
    )
    {
        err(p, msg('moveEngagement'));
    }
    applyExclusiveSelectorRules(eff, p, err);
    if (eff.funded !== undefined)
    {
        validateFundedPart(eff, p, err);
    }
    for (const numeric of NUMERIC_EFFECT_FIELDS)
    {
        if (eff[numeric] !== undefined)
        {
            validateFormula(eff[numeric], `${p}.${numeric}`, vctx);
        }
    }
    if (eff.if !== undefined)
    {
        validatePredicate(eff.if, `${p}.if`, vctx);
    }
    validateNestedParts(eff, p, vctx);
    for (const [field, reg] of Object.entries(spec.refs))
    {
        const v = eff[field];
        if (typeof v === TYPES.string && !vctx.ids[reg].has(v))
        {
            err(`${p}.${field}`, msg('danglingRef', { reg, value: v }));
        }
    }
    if (TAGGED_EFFECT_OPS.includes(eff.op) && eff.tags !== undefined)
    {
        validateEffectTags(eff, p, vctx);
    }
    applyForbiddenTargetRules(eff, p, err);
    if (
        eff.op === OPS.addFlaskCapacity
        && (!Number.isInteger(eff.amount) || eff.amount < BOUNDS.minPositiveInt)
    )
    {
        err(`${p}.amount`, msg('positiveInteger'));
    }
}

export function validateEffects(effects, path, vctx)
{
    const { err } = vctx;
    if (!Array.isArray(effects))
    {
        err(path, msg('expectedEffectsArray', { got: describe(effects) }));
        return;
    }
    effects.forEach((eff, i) => validateSingleEffect(eff, `${path}[${i}]`, vctx));
}

function refuseChoiceEffect(effect, path, vctx)
{
    const rule = RefusedChoiceEffect(effect);
    if (rule)
    {
        vctx.err(
            path,
            msg('triggerChoiceRefused', {
                op: rule.op,
                field: rule.field,
            }),
        );
    }
}

function refuseChoiceEffects(effects, path, vctx)
{
    (Array.isArray(effects) ? effects : []).forEach((effect, index) =>
    {
        const effectPath = `${path}[${index}]`;
        refuseChoiceEffect(effect, effectPath, vctx);
        for (const field of NESTED.effectLists)
        {
            refuseChoiceEffects(effect?.[field], childPath(effectPath, field), vctx);
        }
    });
}

/** One effect of a trigger's `do`: the effect grammar, and no effect that asks the player. */
export function ValidateTriggerEffect(effect, path, vctx)
{
    validateSingleEffect(effect, path, vctx);
    refuseChoiceEffect(effect, path, vctx);
    for (const field of NESTED.effectLists)
    {
        refuseChoiceEffects(effect?.[field], childPath(path, field), vctx);
    }
}

function applyTriggerFieldRules(trig, p, err)
{
    for (const rule of TRIGGER_FIELD_RULES)
    {
        const value = trig[rule.field];
        if (value === undefined)
        {
            continue;
        }
        let valid = true;
        if (rule.kind === 'boolean')
        {
            valid = typeof value === TYPES.boolean;
        }
        else if (rule.kind === 'integer')
        {
            valid = Number.isInteger(value);
        }
        else if (rule.kind === 'positiveInt')
        {
            valid = Number.isInteger(value) && value >= BOUNDS.minPositiveInt;
        }
        else if (rule.kind === 'range')
        {
            valid = Number.isFinite(value) && value >= rule.min && value <= rule.max;
        }
        else if (rule.kind === 'enum')
        {
            valid = rule.values.includes(value);
        }
        if (!valid)
        {
            err(`${p}.${rule.field}`, msg(rule.messageKey));
        }
    }
}

export function validateTriggers(triggers, path, vctx, excludeEvents = [], refuseChoices = false)
{
    const { err } = vctx;
    if (!Array.isArray(triggers))
    {
        err(path, msg('expectedTriggersArray', { got: describe(triggers) }));
        return;
    }
    triggers.forEach((trig, i) =>
    {
        const p = `${path}[${i}]`;
        if (!isPlainObject(trig))
        {
            err(p, msg('triggerMustBeObject', { got: describe(trig) }));
            return;
        }
        for (const key of Object.keys(trig))
        {
            if (!TRIGGER_FIELDS.has(key))
            {
                err(`${p}.${key}`, msg('unknownTriggerField', { key }));
            }
        }
        if (!TRIGGER_EVENTS.includes(trig.on))
        {
            err(`${p}.on`, msg('unknownTriggerEvent', { event: trig.on }));
        }
        if (excludeEvents.includes(trig.on))
        {
            err(`${p}.on`, msg('excludedTriggerEvent', { event: trig.on }));
        }
        if (trig.if !== undefined)
        {
            validatePredicate(trig.if, `${p}.if`, vctx);
        }
        applyTriggerFieldRules(trig, p, err);
        const doPath = `${p}.do`;
        validateEffects(trig.do, doPath, vctx);
        if (refuseChoices)
        {
            refuseChoiceEffects(trig.do, doPath, vctx);
        }
    });
}

// The parameters each condition accepts, from the conditions vocabulary.
const PREDICATE_FIELDS = Object.fromEntries(
    VocabEntries(VOCAB_KINDS.conditions).map((entry) => [entry.id, entry[FIELDS.fields] ?? []]),
);

function applyPredicateRule(rule, pred, path, vctx)
{
    const { err } = vctx;
    const value = pred[rule.field];
    const fieldPath = `${path}.${rule.field}`;
    if (rule.kind === 'registry')
    {
        if (typeof value !== TYPES.string || !vctx.ids[rule.registry].has(value))
        {
            err(fieldPath, msg(rule.messageKey, { [rule.valueToken]: value }));
        }
        return;
    }
    if (rule.kind === 'registryOrList')
    {
        const list = effectGrammarConfig[rule.list];
        const knownDynamic = rule.registry === 'stances'
            && (KNOWN_COMBAT_STANCES.has(value) || Boolean(vctx.combatStanceIds?.has(value)));
        if (
            typeof value !== TYPES.string
            || (!vctx.ids[rule.registry].has(value) && !list.includes(value) && !knownDynamic)
        )
        {
            err(fieldPath, msg(rule.messageKey, { [rule.valueToken]: value }));
        }
        return;
    }
    if (rule.kind === 'sourceEnum' || rule.kind === 'enum')
    {
        const allowed = rule.source ? ENUM_SOURCES[rule.source] : rule.values;
        if (!allowed.includes(value))
        {
            const tokens = {};
            if (rule.valueToken)
            {
                tokens[rule.valueToken] = value;
            }
            if (rule.allowedToken)
            {
                tokens[rule.allowedToken] = allowed.join(LIST_JOIN);
            }
            err(fieldPath, msg(rule.messageKey, tokens));
        }
        return;
    }
    if (rule.kind === 'nonEmptyString')
    {
        if (typeof value !== TYPES.string || !value.trim())
        {
            err(fieldPath, msg(rule.messageKey));
        }
        return;
    }
    if (rule.kind === 'registryArray')
    {
        if (!Array.isArray(value) || !value.length || value.some(id => !vctx.ids[rule.registry].has(id)))
        {
            err(fieldPath, msg(rule.messageKey));
        }
        return;
    }
    if (rule.kind === 'nodeTag')
    {
        if (typeof value !== TYPES.string || !vctx.nodeIds || !vctx.nodeIds.has(value))
        {
            err(fieldPath, msg(rule.messageKey, { [rule.valueToken]: value }));
        }
        return;
    }
    if (rule.kind === 'positiveInt')
    {
        if (!Number.isInteger(value) || value < BOUNDS.minPositiveInt)
        {
            err(fieldPath, msg(rule.messageKey));
        }
        return;
    }
    if (rule.kind === 'number')
    {
        if (typeof value !== TYPES.number)
        {
            err(fieldPath, msg(rule.messageKey));
        }
        return;
    }
    if (rule.kind === 'skillTrack')
    {
        if (typeof value !== TYPES.string || !value)
        {
            err(fieldPath, msg('skillTrackGot', { got: describe(value) }));
        }
        else if (vctx.skillIds && !vctx.skillIds.has(value))
        {
            err(
                fieldPath,
                msg('unknownSkillTrack', {
                    skill: value,
                    tracks: [...vctx.skillIds].join(LIST_JOIN),
                }),
            );
        }
        return;
    }
    if (rule.kind === 'predicateArray')
    {
        if (!Array.isArray(value))
        {
            err(fieldPath, msg(rule.messageKey, { pred: pred.p }));
        }
        else
        {
            value.forEach((sub, i) => validatePredicate(sub, `${fieldPath}[${i}]`, vctx));
        }
        return;
    }
    if (rule.kind === 'predicateChild')
    {
        validatePredicate(value, fieldPath, vctx);
    }
}

function validateTurnMetricPredicate(pred, path, vctx)
{
    const { err } = vctx;
    if (!ABILITY_TURN_METRICS.includes(pred.metric))
    {
        err(`${path}.metric`, msg('unknownTurnMetric'));
    }
    if (TAG_PLAY_METRICS.includes(pred.metric) && !vctx.nodeIds.has(pred.tag))
    {
        err(`${path}.tag`, msg('mustNameCardTag'));
    }
    if (
        pred.metric === FIELDS.sameCardPlays
        && pred.cardId !== FIELDS.eventCardId
        && !vctx.ids.cards.has(pred.cardId)
    )
    {
        err(`${path}.cardId`, msg('mustNameCardOrEvent'));
    }
    if (pred.atLeast === undefined && pred.atMost === undefined)
    {
        err(path, msg('turnMetricBoundRequired'));
    }
    for (const key of BOUND_FIELDS)
    {
        if (
            pred[key] !== undefined
            && (!Number.isFinite(pred[key]) || pred[key] < BOUNDS.minNonNegative)
        )
        {
            err(`${path}.${key}`, msg('finiteNonNegativeBound'));
        }
    }
    if (
        pred.atLeast !== undefined
        && pred.atMost !== undefined
        && pred.atLeast > pred.atMost
    )
    {
        err(path, msg('turnMetricBoundsReversed'));
    }
}

export function validatePredicate(pred, path, vctx)
{
    const { err } = vctx;
    if (!isPlainObject(pred) || typeof pred.p !== TYPES.string)
    {
        err(path, msg('predicateShape', { got: describe(pred) }));
        return;
    }
    if (!PREDICATES.includes(pred.p))
    {
        err(path, msg('unknownPredicate', { pred: pred.p }));
        return;
    }
    const allowed = new Set([FIELDS.predicateKey, ...PREDICATE_FIELDS[pred.p]]);
    for (const key of Object.keys(pred))
    {
        if (!allowed.has(key))
        {
            err(`${path}.${key}`, msg('unknownPredicateField', { key, pred: pred.p }));
        }
    }
    const conditionEntry = VocabEntry(VOCAB_KINDS.conditions, pred.p);
    for (const problem of MissingRequiredFields(pred, conditionEntry, path))
    {
        err(path, problem);
    }
    const predOf = conditionEntry?.of ?? [
        ...DEFAULT_PREDICATE_OF,
        ...(pred.p === PRED_IDS.hasStatus ? HAS_STATUS_EXTRA_OF : []),
    ];
    const allowedSnapshots = pred.p === PRED_IDS.turnMetric
        ? TURN_METRIC_SNAPSHOTS
        : DEFAULT_SNAPSHOTS;
    if (pred.snapshot !== undefined && !allowedSnapshots.includes(pred.snapshot))
    {
        err(`${path}.snapshot`, msg('unknownSnapshot'));
    }
    if (pred.of !== undefined && !predOf.includes(pred.of))
    {
        err(
            `${path}.of`,
            msg('unknownEntityRef', {
                of: pred.of,
                allowed: predOf.join(LIST_JOIN),
            }),
        );
    }
    const rules = PREDICATE_RULES[pred.p];
    if (rules)
    {
        for (const rule of rules)
        {
            applyPredicateRule(rule, pred, path, vctx);
        }
        return;
    }
    if (pred.p === PRED_IDS.turnMetric)
    {
        validateTurnMetricPredicate(pred, path, vctx);
        return;
    }
    if (pred.p === PRED_IDS.resourcePaid)
    {
        const amount = pred.amount ?? BOUNDS.minPositiveInt;
        if (
            !PAID_RESOURCES.includes(pred.resource)
            || !Number.isSafeInteger(amount)
            || amount < BOUNDS.minNonNegative
        )
        {
            err(path, msg('resourcePaid'));
        }
        return;
    }
    ValidateConditionTree(pred, path, vctx);
}

export function validateFormula(value, path, vctx)
{
    const { err } = vctx;
    if (typeof value === TYPES.number)
    {
        if (Number.isNaN(value))
        {
            err(path, msg('formulaNaN'));
        }
        return;
    }
    if (!isFormula(value))
    {
        err(path, msg('formulaShape', { got: describe(value) }));
        return;
    }
    if (!FORMULA_OPS.includes(value.f))
    {
        err(path, msg('unknownFormulaOp', { op: value.f }));
        return;
    }
    const allowed = new Set([FIELDS.formulaKey, ...FORMULA_FIELDS[value.f]]);
    for (const key of Object.keys(value))
    {
        if (!allowed.has(key))
        {
            err(`${path}.${key}`, msg('unknownFormulaField', { key, op: value.f }));
        }
    }
    if (value.of !== undefined && !FORMULA_OF.includes(value.of))
    {
        err(
            `${path}.of`,
            msg('unknownEntityRef', {
                of: value.of,
                allowed: FORMULA_OF.join(LIST_JOIN),
            }),
        );
    }
    if (FORMULA_ARGS_OPS.includes(value.f))
    {
        if (!Array.isArray(value.args))
        {
            err(`${path}.args`, msg('formulaArgsArray', { op: value.f }));
        }
        else
        {
            value.args.forEach((a, i) => validateFormula(a, `${path}.args[${i}]`, vctx));
        }
    }
    if (
        value.f === FORMULA_OP_IDS.metric
        && value.statuses !== undefined
        && (!Array.isArray(value.statuses) || value.statuses.some(id => !vctx.ids.statuses.has(id)))
    )
    {
        err(`${path}.statuses`, msg('unknownMetricStatus'));
    }
    if (value.f === FORMULA_OP_IDS.metric && !FORMULA_METRICS.includes(value.metric))
    {
        err(`${path}.metric`, msg('unknownCombatMetric'));
    }
    if (
        value.f === FORMULA_OP_IDS.stacks
        && (typeof value.status !== TYPES.string || !vctx.ids.statuses.has(value.status))
    )
    {
        err(`${path}.status`, msg('danglingStatus', { status: value.status }));
    }
    if (FORMULA_OF_REQUIRED_OPS.includes(value.f) && value.of === undefined)
    {
        err(`${path}.of`, msg('formulaRequiresOf', { op: value.f }));
    }
    if (value.f === FORMULA_OP_IDS.statOf)
    {
        ValidateStatOf(value, path, vctx);
    }
    if (value.f === FORMULA_OP_IDS.traitBonus)
    {
        if (value.base === undefined)
        {
            err(`${path}.base`, msg('traitBonusBase'));
        }
        else
        {
            validateFormula(value.base, `${path}.base`, vctx);
        }
    }
    for (const rule of FORMULA_NUMBER_FIELD_RULES)
    {
        if (value.f === rule.op && typeof value[rule.field] !== TYPES.number)
        {
            err(`${path}.${rule.field}`, msg(rule.messageKey));
        }
    }
}
