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
import { TriggerSentences } from './triggerWords.js';

const SUBCLASS_PREFIX = effectConfig.subclassPrefix;
const AREA_TAG = effectConfig.areaTag;
const SELF_TARGET = effectConfig.selfTarget;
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

function effectClause(effect, area)
{
    if (effect.op === APPLY_STATUS_OP)
    {
        return statusClause(effect, area);
    }
    const amount = typeof effect.amount === NUMBER_TYPE
        ? effect.amount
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
            area,
            times,
            plural,
        },
    );
    return rendered !== null
        ? rendered
        : fallbackClause(effect);
}

// Number repeated tokens ({damage}, {damage.2}) to match playingCard.js bindings.
function numberRepeatedTokens(clauses)
{
    const counts = new Map();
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

/** The trigger sentences of one custom tag, for the tag's tooltip; none for another tag. */
export function TagTriggerSentences(tagId)
{
    const tag = ActiveCustomTags().tags.find((entry) => entry.id === tagId);
    return tag?.triggers
        ? TriggerSentences({ triggers: tag.triggers }, effectClause)
        : [];
}

export function TextFromEffects(def)
{
    if (def.id?.startsWith(SUBCLASS_PREFIX))
    {
        return SubclassCardText(def.effects || [], def.keywords || []);
    }
    const area = (def.tags || []).includes(AREA_TAG)
        ? clauseText.areaSuffix()
        : '';
    const clauses = numberRepeatedTokens(
        (def.effects || []).map(effect => effectClause(effect, area)),
    );
    for (const keyword of def.keywords || [])
    {
        clauses.push(clauseText.keywordTemplate({ keyword: Capitalise(keyword) }));
    }
    clauses.push(...TriggerSentences(def, effectClause));
    return clauses.join(CLAUSE_SEPARATOR) || clauseText.noEffect();
}
