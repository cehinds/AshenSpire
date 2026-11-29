// Roll receipts: every roll in the combat log is "total vs DC", and the
// full-detail log itemises it. A receipt is plain data built from a public event, never from
// hidden state, and never draws a number:
//   { kind, die, dice?, mode?, parts: [{label, value, note?}], total,
//     dcParts: [{label, value}], dc, success, chance?, compare? }
// `compare` is how the total meets the DC: 'gte' (default, d20 rolls), 'lte' (an old d100 under
// a percentage chance) or 'lt' (an old crit roll under its chance). Percentage chances are now
// d20s that meet a target: 'gte' with dc = the target and dcParts = the source chance.
import { t } from './strings.js';
import { attributes as ATTRIBUTES } from '../content/generated/attributes.js';
import { d20ModeChance, effectiveD20Percent } from './d20Chance.js';

const D20 = 'd20';
const D100 = 'd100';
const NATURAL_HIT = 20;
const NATURAL_MISS = 1;
const ADVANTAGE = 'advantage';
const DISADVANTAGE = 'disadvantage';
const NORMAL_MODE = 'normal';
const ROLL_MODES = [
    ADVANTAGE,
    DISADVANTAGE,
];
const COMPARE = Object.freeze({
    atLeast: 'gte',
    atMost: 'lte',
    below: 'lt',
});
// Shown chances keep one decimal place.
const CHANCE_PRECISION = 10;
const TOTAL_DECIMALS = 2;
const LABELS = Object.freeze({
    precision: 'Precision',
    evasion: 'Evasion',
    die: 'd20',
    natural20Legacy: 'natural 20 hits',
    neededLegacy: 'Needed (8 + Evasion − Precision)',
    rank: 'rank',
    poise: 'Poise',
    level: 'level',
    critChance: 'Crit chance %',
    chance: 'Chance %',
    wisdom: 'WIS',
    dodgeBonus: 'Dexterity + Weight Class',
    bonus: 'bonus',
});
const CONTEST_DC_LABELS = Object.freeze({
    poise: LABELS.poise,
    level: LABELS.level,
});
const STRING_KEYS = Object.freeze({
    natural20: 'combat.roll.natural20',
    natural1: 'combat.roll.natural1',
    nat20: 'combat.roll.nat20',
    nat1: 'combat.roll.nat1',
    verdictPrefix: 'combat.roll.',
    roll: 'combat.log.roll',
    rollNatural: 'combat.log.rollNatural',
});
const VERDICT = Object.freeze({
    accuracy: [
        'hit',
        'miss',
    ],
    contest: [
        'success',
        'fail',
    ],
    crit: [
        'crit',
        'noCrit',
    ],
    perception: [
        'read',
        'unread',
    ],
});
const DEFAULT_VERDICT = VERDICT.contest;

function isFiniteValue(value)
{
    return Number.isFinite(Number(value)) && value !== null && value !== '';
}

function numberOf(value)
{
    return isFiniteValue(value)
        ? Number(value)
        : 0;
}

function attributeLabel(id)
{
    return ATTRIBUTES.find(row => row.id === id)?.shortLabel || String(id || '');
}

function roundedChance(value)
{
    return Math.round(value * CHANCE_PRECISION) / CHANCE_PRECISION;
}

function knownMode(mode)
{
    return ROLL_MODES.includes(mode)
        ? mode
        : null;
}

function keptDie(dice, mode)
{
    if (mode === DISADVANTAGE)
    {
        return Math.min(...dice);
    }
    if (mode === ADVANTAGE)
    {
        return Math.max(...dice);
    }
    return dice[0];
}

function precisionParts(event)
{
    const itemised = [
        event.precisionParts,
        event.accuracyParts,
    ].find(list => Array.isArray(list) && list.length);
    if (!itemised)
    {
        return [{
            label: LABELS.precision,
            value: numberOf(event.accuracy),
        }];
    }
    return itemised.map(({
        label,
        value,
        note,
    }) => ({
        label,
        value: numberOf(value),
        ...(note
            ? { note }
            : {}),
    }));
}

function contestedAccuracy(base, event)
{
    const precision = precisionParts(event);
    return {
        ...base,
        parts: precision,
        total: numberOf(event.attackTotal),
        dcParts: [
            {
                label: LABELS.die,
                value: numberOf(event.evasionDie),
            },
            {
                label: LABELS.evasion,
                value: numberOf(event.evasion),
            },
        ],
        dc: numberOf(event.evasionTotal),
    };
}

// The kept die (strict natural): a kept 1 always misses and a kept 20 always hits.
function fixedDefenseAccuracy(base, event)
{
    const precision = precisionParts(event);
    const kept = keptDie(base.dice, base.mode);
    const natural = kept === NATURAL_MISS || kept === NATURAL_HIT
        ? kept
        : null;
    const total = numberOf(event.attackTotal);
    const dc = numberOf(event.evasionTotal ?? event.evasion);
    // Decided: the natural die overrode what the total alone would have said.
    const decided = natural != null && (total >= dc) !== (natural === NATURAL_HIT);
    const noteKey = natural === NATURAL_HIT
        ? STRING_KEYS.natural20
        : STRING_KEYS.natural1;
    return {
        ...base,
        ...(natural
            ? { note: t(noteKey) }
            : {}),
        ...(decided
            ? { natural }
            : {}),
        parts: precision,
        total,
        dcParts: [{
            label: LABELS.evasion,
            value: numberOf(event.evasion),
        }],
        dc,
    };
}

// Legacy: the used die must reach the number Precision and Evasion leave it needing.
// A natural 20 on either die hits whatever the mode keeps, so that die is the one shown.
function legacyAccuracy(base, event)
{
    const dice = base.dice;
    const natural = dice.includes(NATURAL_HIT);
    const used = natural
        ? NATURAL_HIT
        : keptDie(dice, base.mode);
    return {
        ...base,
        ...(natural && dice.length > 1
            ? { note: LABELS.natural20Legacy }
            : {}),
        parts: [],
        total: used,
        dcParts: [{
            label: LABELS.neededLegacy,
            value: numberOf(event.need),
        }],
        dc: numberOf(event.need),
    };
}

function contestDcLabel(part)
{
    return Object.hasOwn(CONTEST_DC_LABELS, part.id)
        ? CONTEST_DC_LABELS[part.id]
        : attributeLabel(part.id);
}

// A modified (advantage or disadvantage) chance is worked from the rounded chance (32% with
// advantage reads 51%), shown only when it differs from the base (a sure 100% prints none).
function modifiedChance(event, mode)
{
    const base = effectiveD20Percent(event.chance);
    const modeFlags = {
        advantage: mode === ADVANTAGE,
        disadvantage: mode === DISADVANTAGE,
    };
    const modifiedValue = roundedChance(d20ModeChance(event.chance, modeFlags));
    return mode && isFiniteValue(event.effectiveChance) && modifiedValue !== base
        ? modifiedValue
        : null;
}

function eventRolls(event)
{
    return Array.isArray(event.rolls) && event.rolls.length
        ? event.rolls.map(numberOf)
        : [numberOf(event.roll)];
}

// The shared shape of a percentage chance rolled as a d20: success on d20 >= target, the source
// chance kept as the note. The chance shown is the one the d20 really rolls: 32% reads 30%.
function d20ChanceReceipt(event, kind)
{
    const rolls = eventRolls(event);
    const mode = knownMode(event.mode);
    const modified = modifiedChance(event, mode);
    return {
        kind,
        die: D20,
        dice: rolls,
        ...(rolls.length > 1 && mode
            ? { mode }
            : {}),
        parts: [],
        total: numberOf(event.roll),
        compare: COMPARE.atLeast,
        dcParts: [{
            label: LABELS.chance,
            value: effectiveD20Percent(event.chance),
        }],
        dc: numberOf(event.target),
        ...(modified != null
            ? { chance: modified }
            : {}),
        success: !!event.success,
    };
}

// Two different dice name their mode by the kept one; advantage keeps `advantageDie`.
function inferredMode(
    rolls,
    keptRoll,
    advantageDie,
)
{
    if (rolls.length <= 1 || rolls[0] === rolls[1])
    {
        return null;
    }
    return keptRoll === advantageDie
        ? ADVANTAGE
        : DISADVANTAGE;
}

// Events logged before d20 chances carry a d100 (low roll wins) and no target.
function legacyPercentReceipt(event, kind)
{
    const rolls = eventRolls(event);
    // Advantage keeps the lower d100, disadvantage the higher; equal dice cannot tell, so no label.
    const mode = event.mode || inferredMode(
        rolls,
        numberOf(event.roll),
        Math.min(...rolls),
    );
    const effectiveShown = isFiniteValue(event.effectiveChance)
        && event.effectiveChance !== event.chance;
    return {
        kind,
        die: D100,
        dice: rolls,
        ...(rolls.length > 1 && ROLL_MODES.includes(mode)
            ? { mode }
            : {}),
        parts: [],
        total: numberOf(event.roll),
        compare: COMPARE.atMost,
        dcParts: [{
            label: LABELS.chance,
            value: numberOf(event.chance),
        }],
        dc: numberOf(event.chance),
        ...(effectiveShown
            ? { chance: roundedChance(event.effectiveChance) }
            : {}),
        success: !!event.success,
    };
}

function d20PercentMode(event)
{
    if (ROLL_MODES.includes(event.mode))
    {
        return event.mode;
    }
    if (!Array.isArray(event.rolls))
    {
        return null;
    }
    return inferredMode(
        event.rolls,
        numberOf(event.roll),
        Math.max(...event.rolls),
    );
}

function accuracyBase(event, dice)
{
    return {
        kind: 'accuracy',
        die: D20,
        dice,
        mode: event.mode || NORMAL_MODE,
        success: event.type === 'attackHit',
        ...(isFiniteValue(event.hitChance)
            ? { chance: numberOf(event.hitChance) }
            : {}),
    };
}

export function AccuracyRollReceipt(event)
{
    const dice = Array.isArray(event.dice)
        ? event.dice.filter(isFiniteValue)
        : [];
    if (!dice.length)
    {
        // An automatic outcome: nothing was rolled.
        return null;
    }
    const base = accuracyBase(event, dice);
    if (event.evasionDie != null && isFiniteValue(event.attackTotal))
    {
        return contestedAccuracy(base, event);
    }
    if (event.fixedDefense && isFiniteValue(event.attackTotal))
    {
        return fixedDefenseAccuracy(base, event);
    }
    if (!isFiniteValue(event.need))
    {
        return null;
    }
    return legacyAccuracy(base, event);
}
export const accuracyRollReceipt = AccuracyRollReceipt;

export function ContestRollReceipt(event)
{
    const contest = event.contest || event;
    if (!isFiniteValue(contest.roll) || !isFiniteValue(contest.total) || !isFiniteValue(contest.dc))
    {
        return null;
    }
    const parts = (contest.parts || []).map(part => ({
        label: attributeLabel(part.id),
        value: numberOf(part.value),
    }));
    const rank = isFiniteValue(contest.rank)
        ? numberOf(contest.rank)
        : 1;
    if (rank)
    {
        parts.push({
            label: LABELS.rank,
            value: rank,
        });
    }
    const dcParts = (contest.dcParts || []).map(part => ({
        label: contestDcLabel(part),
        value: numberOf(part.value),
    }));
    return {
        kind: 'contest',
        die: D20,
        dice: [numberOf(contest.roll)],
        parts,
        total: numberOf(contest.total),
        dcParts,
        dc: numberOf(contest.dc),
        success: event.type === 'contestPassed',
    };
}
export const contestRollReceipt = ContestRollReceipt;

// A crit is a d20 that must meet a target derived from its chance: "d20 [17] needs ≥ 18".
// Events logged before that carry a float roll under the chance and no target.
export function CritRollReceipt(event)
{
    if (!isFiniteValue(event.roll) || !isFiniteValue(event.chance))
    {
        return null;
    }
    if (isFiniteValue(event.target))
    {
        return d20ChanceReceipt(event, 'crit');
    }
    return {
        kind: 'crit',
        die: D100,
        dice: [numberOf(event.roll)],
        parts: [],
        total: numberOf(event.roll),
        compare: COMPARE.below,
        dcParts: [{
            label: LABELS.critChance,
            value: numberOf(event.chance),
        }],
        dc: numberOf(event.chance),
        success: !!event.success,
    };
}
export const critRollReceipt = CritRollReceipt;

export function PerceptionRollReceipt(event)
{
    if (!isFiniteValue(event.roll) || !isFiniteValue(event.dc))
    {
        return null;
    }
    const dcParts = (event.dcParts || []).map(({ label, value }) => ({
        label,
        value: numberOf(value),
    }));
    return {
        kind: 'perception',
        die: D20,
        dice: [numberOf(event.roll)],
        parts: [{
            label: LABELS.wisdom,
            value: numberOf(event.wisdom),
        }],
        total: numberOf(event.total ?? numberOf(event.roll) + numberOf(event.wisdom)),
        dcParts,
        dc: numberOf(event.dc),
        success: !!event.passed,
    };
}
export const perceptionRollReceipt = PerceptionRollReceipt;

// A status buildup or recovery chance, rolled as a d20 that must meet a target.
export function PercentRollReceipt(event, kind)
{
    if (!isFiniteValue(event.roll) || !isFiniteValue(event.chance))
    {
        return null;
    }
    if (!isFiniteValue(event.target))
    {
        return legacyPercentReceipt(event, kind);
    }
    const mode = d20PercentMode(event);
    return d20ChanceReceipt(
        {
            ...event,
            mode,
        },
        kind,
    );
}
export const percentRollReceipt = PercentRollReceipt;

// Distance avoidance: a d20 that must meet a target; an old log (d100, no target) has no receipt.
export function DistanceRollReceipt(distance)
{
    const rolled = isFiniteValue(distance?.roll)
        && isFiniteValue(distance.target)
        && isFiniteValue(distance.chance);
    if (!rolled)
    {
        return null;
    }
    return d20ChanceReceipt(
        {
            ...distance,
            rolls: distance.dice,
        },
        'distance',
    );
}
export const distanceRollReceipt = DistanceRollReceipt;

export function DodgeRollReceipt(event)
{
    const total = event.check ?? event.roll;
    if (!isFiniteValue(total) || !isFiniteValue(event.difficulty))
    {
        return null;
    }
    const rolled = isFiniteValue(event.roll);
    const bonusShown = rolled && numberOf(event.check) !== numberOf(event.roll);
    const bonusParts = bonusShown
        ? [{
            label: LABELS.dodgeBonus,
            value: numberOf(event.check) - numberOf(event.roll),
        }]
        : [];
    return {
        kind: 'dodge',
        die: D20,
        dice: rolled
            ? [numberOf(event.roll)]
            : [],
        parts: bonusParts,
        total: numberOf(total),
        dcParts: [],
        dc: numberOf(event.difficulty),
        success: !!event.success,
    };
}
export const dodgeRollReceipt = DodgeRollReceipt;

export function EvadeRollReceipt(evade)
{
    if (!isFiniteValue(evade?.roll) || !isFiniteValue(evade.difficulty))
    {
        return null;
    }
    const roll = numberOf(evade.roll);
    const total = isFiniteValue(evade.total)
        ? numberOf(evade.total)
        : roll;
    const dice = Array.isArray(evade.dice) && evade.dice.length
        ? evade.dice.map(numberOf)
        : [roll];
    const bonusParts = total !== roll
        ? [{
            label: LABELS.bonus,
            value: total - roll,
        }]
        : [];
    return {
        kind: 'evade',
        die: D20,
        dice,
        ...(ROLL_MODES.includes(evade.mode)
            ? { mode: evade.mode }
            : {}),
        parts: bonusParts,
        total,
        dcParts: [],
        dc: numberOf(evade.difficulty),
        success: !!evade.success,
    };
}
export const evadeRollReceipt = EvadeRollReceipt;

export function RollVerdictWord(kind, success)
{
    const words = VERDICT[kind] || DEFAULT_VERDICT;
    const word = success
        ? words[0]
        : words[1];
    return t(STRING_KEYS.verdictPrefix + word);
}
export const rollVerdictWord = RollVerdictWord;

/** The compact log line: "Strike: 18 vs 9 · hit". */
export function RollCompactText(what, receipt)
{
    const naturalKey = receipt.natural === NATURAL_HIT
        ? STRING_KEYS.nat20
        : STRING_KEYS.nat1;
    const lineKey = receipt.natural
        ? STRING_KEYS.rollNatural
        : STRING_KEYS.roll;
    return t(lineKey, {
        natural: receipt.natural
            ? t(naturalKey)
            : '',
        what,
        total: Number(receipt.total.toFixed(TOTAL_DECIMALS)),
        dc: Number(receipt.dc.toFixed(TOTAL_DECIMALS)),
        verdict: RollVerdictWord(receipt.kind, receipt.success),
    });
}
export const rollCompactText = RollCompactText;
