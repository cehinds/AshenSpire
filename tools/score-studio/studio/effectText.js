// Card text written from the card's effects: "Write from effects" and, while the card text's
// Auto toggle is on, every feature edit. With Auto off the card text is the designer's own.
import { SubclassCardText } from '../../../src/model/subclassCardGenerator.js';
import { tokenRe } from '../../../src/model/tokens.js';
import { Capitalise } from './studioCore.js';
import { TokenLabel } from './cardText.js';
import { TriggerSentence } from './triggerWords.js';

const SUBCLASS_PREFIX = 'subclass.';
const AREA_TAG = 'targeting:area';
const AREA_SUFFIX = ' to ALL enemies';
const SELF_TARGET = 'self';
const NO_EFFECT_TEXT = 'No effect.';
const DEFAULT_AMOUNT = 1;
const CLAUSE_SEPARATOR = ' ';
const APPLY_STATUS_OP = 'applyStatus';
// Statuses whose clause is fixed text rather than "Gain/Apply {status} Name".
const StatusClause = Object.freeze({
    barrier: 'Gain {barrier} Poise.',
    ward: 'Gain {ward} Ward.',
});
// Each effect op's clause; `amount` is its number (1 when it has none), `area` the area suffix.
const EffectClause = Object.freeze({
    damage: (effect, amount, area) =>
    {
        const times = effect.hits > 1
            ? ` ${effect.hits} times`
            : '';
        return `Deal {damage} damage${times}${area}.`;
    },
    block: () => 'Gain {block} Block.',
    ward: (effect, amount) => `Gain ${amount} Ward.`,
    gainBarrier: () => 'Gain {gainBarrier} Poise.',
    poiseDamage: (effect, amount, area) => `Deal {poiseDamage} Poise damage${area}.`,
    restorePoise: () => 'Restore {restorePoise} Poise.',
    draw: () => 'Draw {draw}.',
    discard: (effect, amount) =>
    {
        const plural = amount === 1
            ? ''
            : 's';
        return `Discard ${amount} card${plural}.`;
    },
    heal: (effect, amount) => `Heal ${amount} HP.`,
    loseHp: (effect, amount) => `Lose ${amount} HP.`,
    restoreStamina: (effect, amount) => `Gain ${amount} SP.`,
    gainEnergy: (effect, amount) => `Gain ${amount} SP.`,
    restoreMana: (effect, amount) => `Gain ${amount} MP.`,
    applyReflect: (effect, amount) => `Gain ${amount} Reflect.`,
    gainCounterStacks: (effect, amount) => `Gain ${amount} Counter.`,
    removeStatus: () => 'Remove a debuff.',
    moveEngagement: () => 'Shift engagement.',
    pullEnemy: () => 'Pull enemy.',
    swapRows: () => 'Swap rows.',
});

function statusClause(effect, area)
{
    if (Object.hasOwn(StatusClause, effect.status))
    {
        return StatusClause[effect.status];
    }
    const onSelf = effect.target === SELF_TARGET;
    const verb = onSelf
        ? 'Gain'
        : 'Apply';
    const statusArea = onSelf
        ? ''
        : area;
    return `${verb} {${effect.status}} ${TokenLabel(effect.status)}${statusArea}.`;
}

// An op with no clause of its own prints its name and number.
function fallbackClause(effect)
{
    const amount = typeof effect.amount === 'number'
        ? ` ${effect.amount}`
        : '';
    return `${effect.op}${amount}.`;
}

function effectClause(effect, area)
{
    if (effect.op === APPLY_STATUS_OP)
    {
        return statusClause(effect, area);
    }
    if (!Object.hasOwn(EffectClause, effect.op))
    {
        return fallbackClause(effect);
    }
    const amount = typeof effect.amount === 'number'
        ? effect.amount
        : DEFAULT_AMOUNT;
    return EffectClause[effect.op](effect, amount, area);
}

// Number repeated tokens ({damage}, {damage.2}) to match playingCard.js bindings.
function numberRepeatedTokens(clauses)
{
    const counts = new Map();
    const dot = SUBCLASS_PREFIX.at(-1);
    return clauses.map((clause) =>
        clause.replace(tokenRe(), (match, name) =>
        {
            const seen = (counts.get(name) || 0) + 1;
            counts.set(name, seen);
            return seen === 1
                ? match
                : [
                    match.slice(0, -1),
                    dot,
                    seen,
                    match.at(-1),
                ].join('');
        }));
}

// A trigger's effects read with their own numbers, since the card's tokens bind to its effects.
function literalClause(effect)
{
    const value = effect.op === APPLY_STATUS_OP
        ? effect.stacks
        : effect.amount;
    const shown = typeof value === 'number'
        ? value
        : DEFAULT_AMOUNT;
    return effectClause(effect, '').replace(tokenRe(), shown);
}

/** The text of a list of effects with their numbers written out ("Gain 3 Block."). */
export function EffectsLiteralText(effects)
{
    return (effects || []).map(literalClause).join(CLAUSE_SEPARATOR) || NO_EFFECT_TEXT;
}

/** One sentence per card trigger, from the event words and the trigger's effects. */
export function TriggerSentences(def)
{
    return (def.triggers || []).map((trigger) =>
        TriggerSentence(trigger, EffectsLiteralText(trigger.do)));
}

export function TextFromEffects(def)
{
    if (def.id?.startsWith(SUBCLASS_PREFIX))
    {
        return SubclassCardText(def.effects || [], def.keywords || []);
    }
    const area = (def.tags || []).includes(AREA_TAG)
        ? AREA_SUFFIX
        : '';
    const clauses = numberRepeatedTokens(
        (def.effects || []).map(effect => effectClause(effect, area)),
    );
    for (const keyword of def.keywords || [])
    {
        clauses.push(`${Capitalise(keyword)}.`);
    }
    clauses.push(...TriggerSentences(def));
    return clauses.join(' ') || NO_EFFECT_TEXT;
}
