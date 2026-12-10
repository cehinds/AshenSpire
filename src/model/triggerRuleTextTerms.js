// src/model/triggerRuleTextTerms.js — reads the inside of one {brace}: keywords, numbers,
// comparisons of this attribute, and amounts such as {1 + 2×MGT}. Pure; signs and words are
// config.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';
import { ParseActionFormula } from './actionFormula.js';
import { TextFailure } from './triggerRuleTextTokens.js';

const { numbers: NUMS } = attributeTriggersConfig;
const {
    syntax: SYNTAX,
    conditions: CONDITIONS,
    comparisonFields: COMPARISON_FIELDS,
    messages: MESSAGES,
} = TEXT;

const NUMBER_TEXT = /^\d+(\.\d+)?$/;
const SIGNED_SPLIT = /([+-])/;
const [CANONICAL_MULTIPLY] = SYNTAX.multiplySigns;
const NEGATIVE = -NUMS.one;

function squeeze(text)
{
    return text.trim().toLowerCase();
}

/** The key of the map whose keyword is the text, without regard to case; undefined if none. */
export function KeyOfKeyword(keywords, text)
{
    const wanted = squeeze(text);
    return Object.keys(keywords).find(key => squeeze(keywords[key]) === wanted);
}

/** { rest } when the text is the keyword, or the keyword and a value after it; else null. */
export function KeywordMatch(keyword, text)
{
    const lowered = text.toLowerCase();
    const wanted = keyword.toLowerCase();
    if (lowered === wanted)
    {
        return { rest: SYNTAX.empty };
    }
    const prefix = wanted + SYNTAX.space;
    return lowered.startsWith(prefix)
        ? { rest: text.slice(prefix.length).trim() }
        : null;
}

/** A plain number written in the text, with an optional leading minus. */
export function ParseNumber(token, text)
{
    const trimmed = text.trim();
    const isNegative = trimmed.startsWith(SYNTAX.minus);
    const digits = isNegative
        ? trimmed.slice(SYNTAX.minus.length)
        : trimmed;
    if (!NUMBER_TEXT.test(digits))
    {
        throw TextFailure.at(token, MESSAGES.badNumber, trimmed);
    }
    return isNegative
        ? -Number(digits)
        : Number(digits);
}

function attributeNames(vocab)
{
    const { attribute } = vocab;
    return [attribute.shortLabel, attribute.label, attribute.id]
        .filter(Boolean)
        .map(squeeze);
}

function isAttributeName(name, vocab)
{
    return attributeNames(vocab).includes(squeeze(name));
}

function firstSign(text, signs)
{
    return signs
        .map(sign => ({
            sign,
            index: text.indexOf(sign),
        }))
        .filter(found => found.index >= NUMS.zero)
        .sort((first, second) => first.index - second.index)[NUMS.zero];
}

function comparisonOf(token, vocab, found, isAtLeast)
{
    const name = token.text.slice(NUMS.zero, found.index).trim();
    const valueText = token.text.slice(found.index + found.sign.length).trim();
    if (squeeze(name) === squeeze(CONDITIONS.hp))
    {
        const isPercent = valueText.endsWith(SYNTAX.percent) && !isAtLeast;
        if (!isPercent)
        {
            throw TextFailure.at(token, MESSAGES.unknownCondition);
        }
        const percentText = valueText.slice(NUMS.zero, -SYNTAX.percent.length);
        return { [COMPARISON_FIELDS.hpPercent]: ParseNumber(token, percentText) };
    }
    if (!isAttributeName(name, vocab))
    {
        throw TextFailure.at(token, MESSAGES.unknownAttribute, name);
    }
    const field = isAtLeast
        ? COMPARISON_FIELDS.atLeast
        : COMPARISON_FIELDS.atMost;
    return { [field]: ParseNumber(token, valueText) };
}

/** { minAttribute } or { maxAttribute } or { maxHpPct } for "MGT ≥ 3" style text; else null. */
export function ParseComparison(token, vocab)
{
    const atLeast = firstSign(token.text, SYNTAX.atLeastSigns);
    const atMost = firstSign(token.text, SYNTAX.atMostSigns);
    const found = [atLeast, atMost]
        .filter(Boolean)
        .sort((first, second) => first.index - second.index)[NUMS.zero];
    if (!found)
    {
        return null;
    }
    return comparisonOf(token, vocab, found, found === atLeast);
}

function signedBodies(text)
{
    const bodies = [];
    let sign = NUMS.one;
    for (const piece of text.split(SIGNED_SPLIT))
    {
        const trimmed = piece.trim();
        if (trimmed === SYNTAX.empty || trimmed === SYNTAX.plus)
        {
            continue;
        }
        if (trimmed === SYNTAX.minus)
        {
            sign *= NEGATIVE;
            continue;
        }
        bodies.push({
            sign,
            body: trimmed,
        });
        sign = NUMS.one;
    }
    return bodies;
}

function termOf(token, body, vocab)
{
    const parts = SYNTAX.multiplySigns
        .reduce((text, sign) => text.split(sign).join(CANONICAL_MULTIPLY), body)
        .split(CANONICAL_MULTIPLY)
        .map(part => part.trim());
    const names = parts.filter(part => isAttributeName(part, vocab));
    const numbers = parts.filter(part => NUMBER_TEXT.test(part));
    const isNumber = parts.length === NUMS.one && numbers.length === NUMS.one;
    // One coefficient at most: a second factor would be read and silently dropped.
    const isNameTerm = names.length === NUMS.one
        && numbers.length <= NUMS.one
        && numbers.length + names.length === parts.length;
    if (!isNumber && !isNameTerm)
    {
        throw TextFailure.at(token, MESSAGES.badAmount, body);
    }
    const magnitude = numbers.length === NUMS.zero
        ? NUMS.one
        : Number(numbers[NUMS.zero]);
    return {
        magnitude,
        scalesAttribute: isNameTerm,
    };
}

/** { scaleByAttribute, scale, flat } for an amount such as "3", "2×MGT" or "-1 + 2×MGT". */
export function ParseAmount(token, vocab)
{
    let flat = NUMS.zero;
    let scale = NUMS.zero;
    let scaleByAttribute = false;
    for (const { sign, body } of signedBodies(token.text))
    {
        const term = termOf(token, body, vocab);
        if (term.scalesAttribute)
        {
            scale += sign * term.magnitude;
            scaleByAttribute = true;
        }
        else
        {
            flat += sign * term.magnitude;
        }
    }
    return {
        scaleByAttribute,
        scale,
        flat,
    };
}

function formulaFailure(token, parsed, vocab)
{
    const detail = parsed.detail ?? token.text;
    const offset = Math.max(token.text.indexOf(detail), NUMS.zero);
    const message = parsed.errorCode === vocab.formula.errorCodes.unknownVar
        ? MESSAGES.unknownFormulaName
        : MESSAGES.badFormulaTerm;
    return TextFailure.within(token, offset, detail.length, message, detail);
}

/**
 * An amount: the old { scaleByAttribute, scale, flat } form when this attribute alone makes it,
 * else { formula } in the passive-stat grammar over every attribute, Lvl and the derived stats.
 */
export function ParseActionAmount(token, vocab)
{
    try
    {
        return ParseAmount(token, vocab);
    }
    catch (oldFailure)
    {
        const parsed = ParseActionFormula(token.text, vocab.formula);
        if (parsed.ok)
        {
            return { formula: parsed.row };
        }
        const isWholeToken = parsed.detail === undefined || parsed.detail === token.text;
        throw isWholeToken
            ? oldFailure
            : formulaFailure(token, parsed, vocab);
    }
}
