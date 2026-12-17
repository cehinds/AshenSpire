// Card text written from the card's effects: "Write from effects" and, while the card text's
// Auto toggle is on, every feature edit. With Auto off the card text is the designer's own.
import effectConfig from './effectText.json' with { type: 'json' };
import { ActiveCustomTags } from '../../../src/model/customTags.js';
import { SubclassCardText } from '../../../src/model/subclassCardGenerator.js';
import { tokenRe } from '../../../src/model/tokens.js';
import { StudioText } from '../studioText.js';
import { TextGroup } from './kit/text.js';
import { Capitalise } from './studioCore.js';
import { TokenLabel } from './cardText.js';
import { AttributeLabel, CardLabel, StanceLabel } from './dynamicChoices.js';
import { TargetLabel } from './featureDefaults.js';
import { ExpandCustomTags } from '../../../src/model/customTags.js';
import { TriggerFold, TriggerSentences } from './triggerWords.js';
import {
    OnceSentence,
    PrefixText,
    FoldKeywordParts,
    ReminderText,
} from '../engineAdapter.js';

const SUBCLASS_PREFIX = effectConfig.subclassPrefix;
const AREA_TAG = effectConfig.areaTag;
const SELF_TARGET = effectConfig.selfTarget;
const OWNER_TARGET = effectConfig.ownerTarget;
const DEFAULT_PILE = effectConfig.defaultPile;
const CHANGE_ATTR_CLAUSES = effectConfig.changeAttributeClauses;
const DEFAULT_AMOUNT = effectConfig.defaultAmount;
const SINGLE_COUNT = effectConfig.singleCount;
const APPLY_STATUS_OP = effectConfig.applyStatusOp;
const NUMBER_TYPE = effectConfig.numberType;
const CLAUSE_SEPARATOR = effectConfig.clauseSeparator;
const KEY_SEPARATOR = effectConfig.keySeparator;
const NOTE_FIELD = effectConfig.noteField;
const clauseText = TextGroup(effectConfig.textGroups.clauses);
const STATUS_CLAUSES_PREFIX = effectConfig.textGroups.statuses;
const OP_CLAUSES_PREFIX = effectConfig.textGroups.ops;

function optionalText(
    groupPrefix,
    entryName,
    tokens,
)
{
    if (!entryName || entryName === NOTE_FIELD)
    {
        return null;
    }
    const fullKey = `${groupPrefix}${KEY_SEPARATOR}${entryName}`;
    if (StudioText(fullKey) === fullKey)
    {
        return null;
    }
    return StudioText(fullKey, tokens);
}

function statusClause(effect, area)
{
    const fixed = optionalText(STATUS_CLAUSES_PREFIX, effect.status);
    if (fixed !== null)
    {
        return fixed;
    }
    const onSelf = effect.target === SELF_TARGET;
    const verb = onSelf
        ? clauseText.gainVerb()
        : clauseText.applyVerb();
    const statusArea = onSelf
        ? ''
        : area;
    const statusToken = `${effectConfig.tokenOpen}${effect.status}${effectConfig.tokenClose}`;
    return clauseText.statusTemplate({
        verb,
        statusToken,
        label: TokenLabel(effect.status),
        area: statusArea,
    });
}

// An op with no clause of its own prints its name and number.
function fallbackClause(effect)
{
    const amount = typeof effect.amount === NUMBER_TYPE
        ? clauseText.fallbackAmount({ amount: effect.amount })
        : '';
    return clauseText.fallbackTemplate({
        op: effect.op,
        amount,
    });
}

function changeAttributeClause(effect)
{
    const rawAmount = typeof effect.amount === NUMBER_TYPE
        ? effect.amount
        : DEFAULT_AMOUNT;
    const isNegative = rawAmount < 0;
    const isSelf = !effect.target
        || effect.target === SELF_TARGET
        || effect.target === OWNER_TARGET;
    const templateKey = isSelf
        ? (isNegative
            ? CHANGE_ATTR_CLAUSES.selfLose
            : CHANGE_ATTR_CLAUSES.selfGain)
        : (isNegative
            ? CHANGE_ATTR_CLAUSES.targetLose
            : CHANGE_ATTR_CLAUSES.targetGain);
    const durationKey = effect.thisTurn === true
        ? CHANGE_ATTR_CLAUSES.thisTurn
        : CHANGE_ATTR_CLAUSES.thisCombat;
    const duration = optionalText(OP_CLAUSES_PREFIX, durationKey) || '';
    const attribute = AttributeLabel(effect.attribute)
        || effect.attribute
        || clauseText.fallbackAttribute();
    return optionalText(
        OP_CLAUSES_PREFIX,
        templateKey,
        {
            amount: Math.abs(rawAmount),
            attribute,
            duration,
            target: TargetLabel(effect.target),
        },
    ) || fallbackClause(effect);
}

function modifierLabel(effect)
{
    const clauses = effectConfig.modifierClauses;
    if (effect.modifies === clauses.attributeModifies)
    {
        return AttributeLabel(effect.attribute) || effect.attribute;
    }
    const targetKey = clauses.targets[effect.modifies];
    return targetKey
        ? optionalText(clauses.targetGroup, targetKey)
        : effect.modifies;
}

function modifierClause(effect)
{
    const clauses = effectConfig.modifierClauses;
    const amount = typeof effect.amount === NUMBER_TYPE
        ? effect.amount
        : DEFAULT_AMOUNT;
    const label = modifierLabel(effect);
    if (!label)
    {
        return fallbackClause(effect);
    }
    const key = amount < 0
        ? clauses.lose
        : clauses.gain;
    return optionalText(
        OP_CLAUSES_PREFIX,
        key,
        {
            amount: Math.abs(amount),
            label,
        },
    ) || fallbackClause(effect);
}

function effectClauseBody(effect, area)
{
    if (effect.op === effectConfig.modifierOp)
    {
        return modifierClause(effect);
    }
    if (effect.op === APPLY_STATUS_OP)
    {
        return statusClause(effect, area);
    }
    if (effect.op === effectConfig.changeAttributeOp)
    {
        return changeAttributeClause(effect);
    }
    if (effect.op === effectConfig.exhaustOp && effect.self === true)
    {
        return optionalText(OP_CLAUSES_PREFIX, effectConfig.exhaustSelfClause)
            || fallbackClause(effect);
    }
    const amount = typeof effect.amount === NUMBER_TYPE
        ? effect.amount
        : DEFAULT_AMOUNT;
    const count = typeof effect.count === NUMBER_TYPE
        ? effect.count
        : DEFAULT_AMOUNT;
    const times = effect.hits > SINGLE_COUNT
        ? clauseText.hitsTimes({ hits: effect.hits })
        : '';
    const plural = amount === SINGLE_COUNT
        ? ''
        : clauseText.pluralSuffix();
    const rendered = optionalText(
        OP_CLAUSES_PREFIX,
        effect.op,
        {
            amount,
            count,
            area,
            times,
            plural,
            label: effect.status
                ? TokenLabel(effect.status)
                : '',
            stance: StanceLabel(effect.stance),
            card: CardLabel(effect.card),
            pile: effect.pile || DEFAULT_PILE,
        },
    );
    return rendered !== null
        ? rendered
        : fallbackClause(effect);
}

function effectClause(effect, area)
{
    const body = effectClauseBody(effect, area);
    if (effect.recurring === true)
    {
        return clauseText.recurringTemplate({ clause: body });
    }
    return body;
}

// Number repeated tokens ({damage}, {damage.2}) to match playingCard.js bindings.
function numberRepeatedTokens(clauses, counts = new Map())
{
    const dot = SUBCLASS_PREFIX.at(-1);
    return clauses.map((clause) =>
        clause.replace(tokenRe(), (match, name) =>
        {
            const seen = (counts.get(name) || 0) + SINGLE_COUNT;
            counts.set(name, seen);
            return seen === SINGLE_COUNT
                ? match
                : [
                    match.slice(0, -1),
                    dot,
                    seen,
                    match.at(-1),
                ].join('');
        }));
}

/** The auto-generated sentence for one trigger on a record, for inline live preview. */
export function TriggerPreviewSentence(def, trigger)
{
    if (!trigger)
    {
        return '';
    }
    const synthetic = {
        ...(def || {}),
        triggers: [trigger],
    };
    try
    {
        const [sentence] = TriggerSentences(synthetic, effectClause);
        return sentence || '';
    }
    catch (error)
    {
        console.error(clauseText.previewFailed(), error);
        return clauseText.previewFallback();
    }
}

/** The trigger sentences of one custom tag, for the tag's tooltip; none for another tag. */
export function TagTriggerSentences(tagId)
{
    const tag = ActiveCustomTags().tags.find((entry) => entry.id === tagId);
    return tag?.triggers
        ? TriggerSentences({ triggers: tag.triggers }, effectClause)
        : [];
}

// The effect lines of a card: its own effects, then its keywords.
function plainClauses(def, counts)
{
    const area = (def.tags || []).includes(AREA_TAG)
        ? clauseText.areaSuffix()
        : '';
    const clauses = numberRepeatedTokens(
        (def.effects || []).map(effect => effectClause(effect, area)),
        counts,
    );
    for (const keyword of def.keywords || [])
    {
        clauses.push(clauseText.keywordTemplate({ keyword: Capitalise(keyword) }));
    }
    return clauses;
}

// A tagged card with effects and no trigger reads as one sentence behind its prefix.
function onlyEffectsSentence(def, prefix)
{
    const effectClauses = numberRepeatedTokens(
        (def.effects || []).map(effect => effectClause(effect, '')),
    );
    const keywords = (def.keywords || [])
        .map(keyword => clauseText.keywordTemplate({ keyword: Capitalise(keyword) }));
    return [
        OnceSentence({
            prefix,
            effects: effectClauses,
        }),
        ...keywords,
    ];
}

export function TextFromEffects(def)
{
    if (def.id?.startsWith(SUBCLASS_PREFIX))
    {
        return SubclassCardText(def.effects || [], def.keywords || []);
    }
    const [firstTrigger] = ExpandCustomTags(def).triggers || [];
    const counts = new Map();
    const clauses = plainClauses(def, counts);
    const leadsText = clauses.length === 0;
    const fold = firstTrigger && leadsText
        ? TriggerFold(def, firstTrigger)
        : null;
    const { skip, stances } = FoldKeywordParts(fold);
    const prefix = PrefixText(def.tags, skip, stances);
    if (prefix && !firstTrigger && (def.effects || []).length)
    {
        return onlyEffectsSentence(def, prefix).join(CLAUSE_SEPARATOR)
            + ReminderText(def.tags, def.type);
    }
    const bind = trigger => numberRepeatedTokens(trigger, counts);
    clauses.push(...TriggerSentences(def, effectClause, leadsText ? prefix : '', fold, bind));
    const text = clauses.join(CLAUSE_SEPARATOR);
    if (!text)
    {
        return clauseText.noEffect();
    }
    const lead = leadsText
        ? text
        : prefix + text;

    return lead + ReminderText(def.tags, def.type);
}
