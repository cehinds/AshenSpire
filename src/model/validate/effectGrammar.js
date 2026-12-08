// src/model/validate/effectGrammar.js — the effect / trigger / predicate / formula grammar checks (SPEC §3.4–§3.6).
// Split out of validate.js; validate.js re-exports the four exported validators, so importers are unchanged.

import { validateZoneEffect } from '../../engine/cardZones.js';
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
import { VOCAB_KINDS, VocabEntries, VocabEntry } from '../ruleVocab.js';
import { MissingRequiredFields } from '../ruleVocabCheck.js';
import { STANCE_CHOICE_SELECTORS } from '../cardChoices.js';
import { effectGrammarConfig } from '../../content/generated/effectGrammarConfig.js';
import { describe, isPlainObject } from './shared.js';
import { RefusedChoiceEffect } from './triggerChoices.js';
import { ValidateConditionTree } from './conditionTrees.js';

const {
    commonEffectFields: COMMON_EFFECT_FIELDS,
    zoneEffectOps: ZONE_EFFECT_OPS,
    booleanEffectFlags: BOOLEAN_EFFECT_FLAGS,
    discardBooleanFlags: DISCARD_BOOLEAN_FLAGS,
    burdenPiles: BURDEN_PILES,
    abilityKinds: ABILITY_KINDS,
    chargeFields: CHARGE_FIELDS,
    damageScopes: DAMAGE_SCOPES,
    moveEngagementTargets: MOVE_ENGAGEMENT_TARGETS,
    moveEngagementBands: MOVE_ENGAGEMENT_BANDS,
    enterStanceManeuvers: ENTER_STANCE_MANEUVERS,
    numericEffectFields: NUMERIC_EFFECT_FIELDS,
    taggedEffectOps: TAGGED_EFFECT_OPS,
    staggerForbiddenTargets: STAGGER_FORBIDDEN_TARGETS,
    flaskCapacityKinds: FLASK_CAPACITY_KINDS,
    positiveLimitFields: POSITIVE_LIMIT_FIELDS,
    triggerFields: TRIGGER_FIELDS_LIST,
    rollScopes: ROLL_SCOPES,
    defaultPredicateOf: DEFAULT_PREDICATE_OF,
    hasStatusExtraOf: HAS_STATUS_EXTRA_OF,
    turnMetricSnapshots: TURN_METRIC_SNAPSHOTS,
    defaultSnapshots: DEFAULT_SNAPSHOTS,
    tagPlayMetrics: TAG_PLAY_METRICS,
    boundFields: BOUND_FIELDS,
    builtinStances: BUILTIN_STANCES,
    paidResources: PAID_RESOURCES,
    formulaFields: FORMULA_FIELDS,
    formulaMetrics: FORMULA_METRICS,
    formulaOfRequiredOps: FORMULA_OF_REQUIRED_OPS,
    formulaArgsOps: FORMULA_ARGS_OPS,
    types: TYPES,
    ops: OPS,
    fields: FIELDS,
    formulaOps: FORMULA_OP_IDS,
    predicates: PRED_IDS,
    bounds: BOUNDS,
    listJoin: LIST_JOIN,
    messages: MESSAGES,
} = effectGrammarConfig;

const TRIGGER_FIELDS = new Set(TRIGGER_FIELDS_LIST);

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

export function validateEffects(effects, path, vctx)
{
    const { err } = vctx;
    if (!Array.isArray(effects))
    {
        err(path, msg('expectedEffectsArray', { got: describe(effects) }));
        return;
    }
    effects.forEach((eff, i) =>
    {
        const p = `${path}[${i}]`;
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
            eff.op === OPS.modifyCards && eff.changes?.hideTurns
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
        const flagNames = eff.op === OPS.discard
            ? [...BOOLEAN_EFFECT_FLAGS, ...DISCARD_BOOLEAN_FLAGS]
            : BOOLEAN_EFFECT_FLAGS;
        for (const flag of flagNames)
        {
            if (eff[flag] !== undefined && typeof eff[flag] !== TYPES.boolean)
            {
                err(`${p}.${flag}`, msg('mustBeBoolean'));
            }
        }
        if (
            eff.op === OPS.addBurden && eff.pile !== undefined
            && !BURDEN_PILES.includes(eff.pile)
        )
        {
            err(`${p}.pile`, msg('burdenPile'));
        }
        if (eff.op === OPS.discard && eff.choose && eff.random)
        {
            err(p, msg('discardChooseRandom'));
        }
        if (eff.op === OPS.grantCardCharge)
        {
            if (typeof eff.key !== TYPES.string || !eff.key.trim())
            {
                err(`${p}.key`, msg('chargeKey'));
            }
            if (eff.cardType !== undefined && !CARD_TYPES.includes(eff.cardType))
            {
                err(`${p}.cardType`, msg('unknownCardType'));
            }
            if (eff.cardTag !== undefined && !vctx.nodeIds.has(eff.cardTag))
            {
                err(`${p}.cardTag`, msg('unknownCardTag'));
            }
            if (eff.abilityKind !== undefined && !ABILITY_KINDS.includes(eff.abilityKind))
            {
                err(`${p}.abilityKind`, msg('abilityKind'));
            }
            if (!CHARGE_FIELDS.some(field => eff[field] !== undefined))
            {
                err(p, msg('chargeBonusRequired'));
            }
            for (const field of CHARGE_FIELDS)
            {
                if (eff[field] !== undefined)
                {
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
            }
            if (eff.buildup !== undefined && !vctx.ids.statuses.has(eff.buildupStatus))
            {
                err(`${p}.buildupStatus`, msg('buildupStatus'));
            }
            if (eff.damageScope !== undefined && !DAMAGE_SCOPES.includes(eff.damageScope))
            {
                err(`${p}.damageScope`, msg('damageScope'));
            }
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
            eff.target !== undefined && !TARGETS.includes(eff.target)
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
        // swapClass is `{ classId } | { random: true }` — one selector, never
        // neither (the door would swap to nothing) nor both (one would be ignored).
        if (eff.op === OPS.swapClass)
        {
            const named = eff.classId !== undefined;
            const random = eff.random !== undefined;
            if (random && eff.random !== true)
            {
                err(`${p}.random`, msg('swapClassRandom'));
            }
            if (named === random)
            {
                err(p, msg('swapClassSelector'));
            }
            else if (named && typeof eff.classId !== TYPES.string)
            {
                err(`${p}.classId`, msg('swapClassId'));
            }
        }
        if (eff[FIELDS.recurring] !== undefined && typeof eff[FIELDS.recurring] !== TYPES.boolean)
        {
            err(`${p}.${FIELDS.recurring}`, msg('recurringBoolean'));
        }
        if (
            eff.op === OPS.exhaust
            && eff[FIELDS.self] !== undefined
            && typeof eff[FIELDS.self] !== TYPES.boolean
        )
        {
            err(`${p}.${FIELDS.self}`, msg('exhaustSelfBoolean'));
        }
        // A fixed-price grade states the part of its restore that pays its own price (`funded`).
        if (eff.funded !== undefined)
        {
            validateFundedPart(eff, p, err);
        }
        // restoreMana restores BY an amount or TO a floor (plan phase 7) — one
        // selector, never neither (nothing to restore) nor both (one ignored).
        if (eff.op === OPS.restoreMana)
        {
            const by = eff.amount !== undefined;
            const to = eff.toFloorPct !== undefined;
            if (by === to)
            {
                err(p, msg('restoreManaSelector'));
            }
        }
        // enterStance enters a named stance OR offers a choice (Warrior's Vow,
        // model/cardChoices.js) — one selector, never neither nor both.
        if (eff.op === OPS.enterStance)
        {
            const named = eff.stance !== undefined || eff.maneuver !== undefined;
            if (eff.maneuver !== undefined && !ENTER_STANCE_MANEUVERS.includes(eff.maneuver))
            {
                err(`${p}.maneuver`, msg('unknownManeuver'));
            }
            const chosen = eff.choose !== undefined;
            if (named === chosen)
            {
                err(p, msg('enterStanceSelector'));
            }
            else if (chosen && !STANCE_CHOICE_SELECTORS.includes(eff.choose))
            {
                err(
                    `${p}.choose`,
                    msg('enterStanceChoose', {
                        allowed: STANCE_CHOICE_SELECTORS.join(LIST_JOIN),
                    }),
                );
            }
        }
        // arcaneBuildup pours BY an amount or a percent OF the target's threshold
        // (plan phase 8) — one selector, never neither nor both.
        if (eff.op === OPS.arcaneBuildup)
        {
            const by = eff.amount !== undefined;
            const pct = eff.pct !== undefined;
            if (by === pct)
            {
                err(p, msg('arcaneBuildupSelector'));
            }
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
            if (!Array.isArray(eff.tags) || !eff.tags.length)
            {
                err(`${p}.tags`, msg('tagsNonEmptyArray', { op: eff.op }));
            }
            else
            {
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
        }
        if (eff.op === OPS.stagger && STAGGER_FORBIDDEN_TARGETS.includes(eff.target))
        {
            err(`${p}.target`, msg('staggerTarget', { target: eff.target }));
        }
        if (eff.op === OPS.addFlaskCapacity)
        {
            if (!FLASK_CAPACITY_KINDS.includes(eff.kind))
            {
                err(`${p}.kind`, msg('flaskKind'));
            }
            if (!Number.isInteger(eff.amount) || eff.amount < BOUNDS.minPositiveInt)
            {
                err(`${p}.amount`, msg('positiveInteger'));
            }
        }
        if (eff.op === OPS.addCard)
        {
            if (eff.pile !== undefined && !PILES.includes(eff.pile))
            {
                err(
                    `${p}.pile`,
                    msg('unknownPile', {
                        pile: eff.pile,
                        legal: PILES.join(LIST_JOIN),
                    }),
                );
            }
            if (eff.position !== undefined && !PILE_POSITIONS.includes(eff.position))
            {
                err(
                    `${p}.position`,
                    msg('unknownPosition', {
                        position: eff.position,
                        legal: PILE_POSITIONS.join(LIST_JOIN),
                    }),
                );
            }
        }
    });
}

function refuseChoiceEffects(effects, path, vctx)
{
    (Array.isArray(effects) ? effects : []).forEach((effect, index) =>
    {
        const rule = RefusedChoiceEffect(effect);
        if (rule)
        {
            vctx.err(
                `${path}[${index}]`,
                msg('triggerChoiceRefused', {
                    op: rule.op,
                    field: rule.field,
                }),
            );
        }
    });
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
        if (trig.once !== undefined && typeof trig.once !== TYPES.boolean)
        {
            err(`${p}.once`, msg('onceBoolean'));
        }
        if (
            trig.chance !== undefined
            && (!Number.isFinite(trig.chance)
                || trig.chance < BOUNDS.chanceMin
                || trig.chance > BOUNDS.chanceMax)
        )
        {
            err(`${p}.chance`, msg('chanceRange'));
        }
        if (trig.rollScope !== undefined && !ROLL_SCOPES.includes(trig.rollScope))
        {
            err(`${p}.rollScope`, msg('invalidRollScope'));
        }
        const doPath = `${p}.do`;
        for (const field of POSITIVE_LIMIT_FIELDS)
        {
            const limitVal = trig[field];
            if (limitVal !== undefined && (!Number.isInteger(limitVal) || limitVal < BOUNDS.minPositiveInt))
            {
                err(`${p}.${field}`, msg('positiveIntShort'));
            }
        }
        if (trig.priority !== undefined && !Number.isInteger(trig.priority))
        {
            err(`${p}.priority`, msg('mustBeInteger'));
        }
        if (trig.allowSecondary !== undefined && typeof trig.allowSecondary !== TYPES.boolean)
        {
            err(`${p}.allowSecondary`, msg('mustBeBooleanShort'));
        }
        if (trig.limitPerTurn !== undefined && !Number.isInteger(trig.limitPerTurn))
        {
            err(`${p}.limitPerTurn`, msg('limitPerTurnInteger'));
        }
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
    const PRED_OF = VocabEntry(VOCAB_KINDS.conditions, pred.p)?.of ?? [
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
    if (pred.of !== undefined && !PRED_OF.includes(pred.of))
    {
        err(
            `${path}.of`,
            msg('unknownEntityRef', {
                of: pred.of,
                allowed: PRED_OF.join(LIST_JOIN),
            }),
        );
    }
    switch (pred.p)
    {
        case PRED_IDS.turnMetric:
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
            break;
        case PRED_IDS.inStance:
            if (
                typeof pred.stance !== TYPES.string
                || (!vctx.ids.stances.has(pred.stance) && !BUILTIN_STANCES.includes(pred.stance))
            )
            {
                err(`${path}.stance`, msg('danglingStance', { stance: pred.stance }));
            }
            break;
        case PRED_IDS.atRange:
            if (!RANGES.includes(pred.range))
            {
                err(
                    `${path}.range`,
                    msg('unknownRange', {
                        range: pred.range,
                        allowed: RANGES.join(LIST_JOIN),
                    }),
                );
            }
            break;
        case PRED_IDS.hasStatus:
        case PRED_IDS.eventStatusIs:
        case PRED_IDS.enemyKilledWithStatus:
            if (typeof pred.status !== TYPES.string || !vctx.ids.statuses.has(pred.status))
            {
                err(`${path}.status`, msg('danglingStatus', { status: pred.status }));
            }
            break;
        case PRED_IDS.chargeAvailable:
        case PRED_IDS.eventChargeConsumed:
            if (typeof pred.key !== TYPES.string || !pred.key.trim())
            {
                err(`${path}.key`, msg('nonemptyChargeKey'));
            }
            break;
        case PRED_IDS.cardAbilityKindIs:
            if (!ABILITY_KINDS.includes(pred.kind))
            {
                err(`${path}.kind`, msg('abilityKind'));
            }
            break;
        case PRED_IDS.enemyNegativeStatusNew:
            if (
                !Array.isArray(pred.statuses) || !pred.statuses.length
                || pred.statuses.some(id => !vctx.ids.statuses.has(id))
            )
            {
                err(`${path}.statuses`, msg('mustNameNegativeStatuses'));
            }
            break;
        case PRED_IDS.cardTypeIs:
            if (!CARD_TYPES.includes(pred.type))
            {
                err(`${path}.type`, msg('unknownPredicateCardType', { type: pred.type }));
            }
            break;
        case PRED_IDS.entityTagIs:
        case PRED_IDS.cardTagIs:
            if (typeof pred.tag !== TYPES.string || !vctx.nodeIds || !vctx.nodeIds.has(pred.tag))
            {
                err(`${path}.tag`, msg('unknownNodeTag', { tag: pred.tag }));
            }
            break;
        case PRED_IDS.everyNthCardThisCombat:
            if (!Number.isInteger(pred.n) || pred.n < BOUNDS.minPositiveInt)
            {
                err(`${path}.n`, msg('nPositiveInt'));
            }
            break;
        case PRED_IDS.random:
            if (typeof pred.pct !== TYPES.number)
            {
                err(`${path}.pct`, msg('pctNumber'));
            }
            break;
        case PRED_IDS.skillLevelAtLeast:
            if (typeof pred.skill !== TYPES.string || !pred.skill)
            {
                err(`${path}.skill`, msg('skillTrackGot', { got: describe(pred.skill) }));
            }
            else if (vctx.skillIds && !vctx.skillIds.has(pred.skill))
            {
                err(
                    `${path}.skill`,
                    msg('unknownSkillTrack', {
                        skill: pred.skill,
                        tracks: [...vctx.skillIds].join(LIST_JOIN),
                    }),
                );
            }
            if (!Number.isInteger(pred.level) || pred.level < BOUNDS.minPositiveInt)
            {
                err(`${path}.level`, msg('levelPositiveInt'));
            }
            break;
        case PRED_IDS.classLevelAtLeast:
            if (!Number.isInteger(pred.level) || pred.level < BOUNDS.minPositiveInt)
            {
                err(`${path}.level`, msg('levelPositiveInt'));
            }
            break;
        case PRED_IDS.resourcePaid:
            if (
                !PAID_RESOURCES.includes(pred.resource)
                || !Number.isSafeInteger(pred.amount ?? BOUNDS.minPositiveInt)
                || (pred.amount ?? BOUNDS.minPositiveInt) < BOUNDS.minNonNegative
            )
            {
                err(path, msg('resourcePaid'));
            }
            break;
        case PRED_IDS.all:
        case PRED_IDS.any:
            if (!Array.isArray(pred.preds))
            {
                err(`${path}.preds`, msg('predsArrayRequired', { pred: pred.p }));
            }
            else
            {
                pred.preds.forEach((sub, i) => validatePredicate(sub, `${path}.preds[${i}]`, vctx));
            }
            break;
        case PRED_IDS.not:
            validatePredicate(pred.pred, `${path}.pred`, vctx);
            break;
        default:
            ValidateConditionTree(pred, path, vctx);
            break;
    }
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
        value.f === FORMULA_OP_IDS.metric && value.statuses !== undefined
        && (!Array.isArray(value.statuses) || value.statuses.some(id => !vctx.ids.statuses.has(id)))
    )
    {
        err(`${path}.statuses`, msg('unknownMetricStatus'));
    }
    if (value.f === FORMULA_OP_IDS.metric && !FORMULA_METRICS.includes(value.metric))
    {
        err(`${path}.metric`, msg('unknownCombatMetric'));
    }
    if (value.f === FORMULA_OP_IDS.stacks)
    {
        if (typeof value.status !== TYPES.string || !vctx.ids.statuses.has(value.status))
        {
            err(`${path}.status`, msg('danglingStatus', { status: value.status }));
        }
        if (value.of === undefined)
        {
            err(`${path}.of`, msg('formulaRequiresOf', { op: value.f }));
        }
    }
    if (FORMULA_OF_REQUIRED_OPS.includes(value.f) && value.of === undefined)
    {
        err(`${path}.of`, msg('formulaRequiresOf', { op: value.f }));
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
        if (typeof value.pct !== TYPES.number)
        {
            err(`${path}.pct`, msg('traitBonusPct'));
        }
    }
    if (value.f === FORMULA_OP_IDS.percentMaxHp && typeof value.pct !== TYPES.number)
    {
        err(`${path}.pct`, msg('percentMaxHpPct'));
    }
}

// ---------------------------------------------------------------------------
// Text templating (SPEC §3.13)
// ---------------------------------------------------------------------------
