// The adapter for the Effects section: the card's effects as the rows the mockup's effectRow
// draws (name, count, target, multiplier, points). It reads the card and its score; it changes
// nothing. The points are what Studio's score gives the row, so they match the card's CP.
import { gameBalance as balance } from '../../../engineAdapter.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    BarrierPoisePerStack,
    StatusLabel,
} from '../../statusLabels.js';
import { Capitalise } from '../../studioCore.js';
import { state } from '../../studioState.js';
import { IsStatusActiveInStudio } from '../../activeTags.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { FaceAmountFor } from '../../cardText.js';
import { AttributeLabel, CardLabel, StanceLabel } from '../../dynamicChoices.js';
import { TARGET_OPTIONS } from '../../featureDefaults.js';
import { EngineBlocks } from '../../featureBlocks.js';
import { DescribeFeature, FeatureTitleText } from '../../featureText.js';
import {
    FeatureScoreChips,
    FeatureScoreRows,
    FormatScore,
    HpCostScores,
} from '../../inspectorScore.js';

const { effects, triggersSection } = inspector;
const {
    fields: effectFields,
    defaults: effectDefaults,
    opGroups,
    exhaustModes,
    wordIds: effectWordIds,
    subPaths: effectSubPaths,
} = effects;
const EFFECTS_TEXT = effects.textPath;
const PATH_SEP = triggersSection.pathSeparator;
const NO_PARTS = {};
const UNIT_MULTIPLIER = effectDefaults.multiplier;
const CHANGE_ATTRIBUTE_OP = opGroups.changeAttribute;
const ENTER_STANCE_OP = opGroups.enterStance;
const STATUS_PARAM_OPS = new Set(opGroups.statusParam);
const CARD_REF_OPS = new Set(opGroups.cardRef);
const CARD_COUNT_OPS = new Set(opGroups.cardCount);
const MOVE_ENGAGEMENT_OP = opGroups.moveEngagement;
const EXHAUST_OP = opGroups.exhaust;
const EXHAUST_SELF_KEY = opGroups.exhaustSelfKey;
const NONLETHAL_OPS = new Set(effects.nonlethalOps);
const PLUS_GLYPH = triggersSection.glyphs.plus;

/** What the rows read from outside the card: the score, its rows and chips, the face amount. */
export const DefaultEffectDeps = Object.freeze({
    scoreOf: (def) => ScoreCardEntry(def),
    rowsOf: (def, scored) => FeatureScoreRows(def, scored.face),
    chipsOf: (rows, scored) => FeatureScoreChips(rows, scored.parts || NO_PARTS),
    hpCostOf: (def, scored) => HpCostScores(def, scored),
    faceAmountOf: (def, index) => FaceAmountFor(def, index),
    formatScore: FormatScore,
    statusWeightOf: (status) => state.scoring.statuses?.[status]?.weight,
    statusIds: () => Object.keys(state.scoring.statuses || {})
        .filter(IsStatusActiveInStudio)
        .sort(),
    tipOf: (kind, id) => FeatureTitleText(DescribeFeature(kind, id)),
    warningOf: (def, feature) => EngineBlocks(def, feature),
});

function effectsWords(key, tokens)
{
    return StudioText([EFFECTS_TEXT, key].join(PATH_SEP), tokens);
}

function ownWords(textKey, fallback, tokens)
{
    const words = StudioText(textKey, tokens);
    return words === textKey
        ? fallback
        : words;
}

/** A status's words from statuses.json / features/*.json (with id when renamed). */
export function StatusName(status)
{
    return StatusLabel(status);
}

/** An effect's words: the Add list's label for the op, else the op in capitals. */
export function EffectName(op)
{
    return ownWords(
        `${effects.opNamePrefix}${op}`,
        Capitalise(op),
        { poisePerStack: BarrierPoisePerStack() },
    );
}

/** A target's short words (Enemy, Self...); an unknown target shows as it is. */
export function TargetName(target)
{
    const key = [
        EFFECTS_TEXT,
        effectSubPaths.targets,
        target,
    ].join(PATH_SEP);
    return ownWords(key, target);
}

/** The targets an effect can take, as { value, label } in Studio's order. */
export function TargetChoices()
{
    return TARGET_OPTIONS.map((target) => (
        {
            value: target,
            label: TargetName(target),
        }
    ));
}

/**
 * The targets a trigger effect can take on `eventId`: the card targets, plus any event target
 * (the attacker) that event's payload names.
 */
export function TriggerTargetChoices(eventId)
{
    const engineTargets = Object.keys(balance.combatRules.eventTargets);
    const offered = engineTargets.filter(
        (target) => triggersSection.eventTargetEvents[target]?.includes(eventId),
    );
    return [
        ...TargetChoices(),
        ...offered.map((target) => (
            {
                value: target,
                label: TargetName(target),
            }
        )),
    ];
}

function countOf(def, effect, index, deps)
{
    const isStatus = effect.op === effects.statusOp;
    const isChangeAttr = effect.op === CHANGE_ATTRIBUTE_OP;
    const isCardCount = CARD_COUNT_OPS.has(effect.op);
    const isBands = effect.op === MOVE_ENGAGEMENT_OP;
    const field = isStatus
        ? effects.stacksField
        : (isCardCount
            ? effectFields.count
            : (isBands
                ? effectFields.bands
                : effects.amountField));
    const rangeKey = isChangeAttr
        ? effectFields.signedAmount
        : field;
    const signed = isChangeAttr || isBands;
    const raw = isStatus
        ? effect.stacks
        : (isChangeAttr || isCardCount || isBands
            ? effect[field]
            : (deps.faceAmountOf(def, index) ?? effect.amount));
    if (raw === undefined)
    {
        return null;
    }
    const isNumber = Number.isFinite(raw);
    const numberText = signed && raw > 0
        ? `${PLUS_GLYPH}${raw}`
        : String(raw);
    return {
        field,
        rangeKey,
        signed,
        value: isNumber
            ? raw
            : null,
        text: isNumber
            ? numberText
            : effectsWords(effectWordIds.formula),
        editable: isNumber,
    };
}

function pointsOf(chip, deps)
{
    if (!chip)
    {
        return {
            text: deps.formatScore(0),
            tip: '',
            shared: false,
        };
    }
    return {
        text: chip.shared
            ? effectsWords(effectWordIds.shared)
            : deps.formatScore(chip.total),
        tip: chip.title || effectsWords(effectWordIds.sharedTip),
        shared: Boolean(chip.shared),
    };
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

function rowOf(def, listed, score, deps)
{
    const {
        effect,
        index,
    } = listed;
    const isStatus = effect.op === effects.statusOp;
    const isExhaustSelf = effect.op === EXHAUST_OP && effect.self === true;
    const id = isStatus
        ? effect.status
        : (isExhaustSelf
            ? EXHAUST_SELF_KEY
            : effect.op);
    const hasTarget = effect.target !== undefined;
    const kind = isStatus
        ? effects.kinds.status
        : effects.kinds.effect;
    return {
        index,
        op: effect.op,
        featureValue: isStatus
            ? `${effects.statusAddPrefix}${id}`
            : `${effects.effectAddPrefix}${isExhaustSelf ? EXHAUST_SELF_KEY : effect.op}`,
        kind,
        id,
        tip: deps.tipOf(kind, isExhaustSelf ? effect.op : id),
        warning: deps.warningOf?.(def, { kind, key: isExhaustSelf ? effect.op : id, effect }) ?? null,
        name: isStatus
            ? StatusName(id)
            : EffectName(id),
        count: isExhaustSelf
            ? null
            : countOf(def, effect, index, deps),
        target: hasTarget
            ? effect.target
            : null,
        targetText: hasTarget
            ? TargetName(effect.target)
            : '',
        attribute: effect.op === CHANGE_ATTRIBUTE_OP
            ? (effect.attribute || '')
            : null,
        attributeText: effect.op === CHANGE_ATTRIBUTE_OP
            ? AttributeLabel(effect.attribute)
            : '',
        thisTurn: effect.op === CHANGE_ATTRIBUTE_OP
            ? effect.thisTurn === true
            : null,
        exhaustMode: exhaustModeOf(effect),
        recurring: effect.recurring === true,
        canRecur: !isExhaustSelf,
        nonlethal: NONLETHAL_OPS.has(effect.op)
            ? effect.nonlethal === true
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
        multiplier: score.sign ?? UNIT_MULTIPLIER,
        points: pointsOf(score.chip, deps),
    };
}

const NO_SCORE = Object.freeze({});

// The score each effect shows, in card order: its feature row's, or its HP cost share.
function effectScores(def, deps)
{
    const scored = deps.scoreOf(def);
    const rows = deps.rowsOf(def, scored);
    const chips = deps.chipsOf(rows, scored);
    const hpCosts = deps.hpCostOf(def, scored);
    const cursor = {
        feature: 0,
        hpCost: 0,
    };
    return (def.effects || []).map((effect) =>
    {
        if (effect.op === effects.hpCostOp)
        {
            const hpCost = hpCosts[cursor.hpCost] || NO_SCORE;
            cursor.hpCost += 1;
            return hpCost;
        }
        const position = cursor.feature;
        cursor.feature += 1;
        return {
            sign: rows[position]?.sign,
            chip: chips[position],
        };
    });
}

/** The effect rows of a card: every effect, the HP cost included (Card basics edits it too). */
export function EffectRows(def, deps = DefaultEffectDeps)
{
    if (!def)
    {
        return [];
    }
    const scores = effectScores(def, deps);
    return (def.effects || []).map((effect, index) => rowOf(
        def,
        {
            effect,
            index,
        },
        scores[index],
        deps,
    ));
}

/** The statuses a status effect can switch to: { value, label, hint } by id. */
export function StatusChoices(deps = DefaultEffectDeps)
{
    return deps.statusIds().map((status) => (
        {
            value: status,
            label: StatusName(status),
            hint: effectsWords(effectWordIds.perStack, { weight: deps.statusWeightOf(status) ?? 0 }),
        }
    ));
}

/** The multiplier the row shows: ×1 for an effect that helps you, ×-1 for one that hurts. */
export function MultiplierText(multiplier)
{
    return `${effects.multiplierGlyph}${multiplier}`;
}
