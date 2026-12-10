// src/model/actionFormula.js — a trigger action's formula amount, in the passive-stat formula
// grammar. Reads, writes and prices it with the Studio's formula rows and the stat-row evaluator.
import { actionFormula as CONFIG } from '../content/generated/actionFormula.js';
import {
    FormatStatFormula,
    FormulaOf,
    FormulaTermKeys,
    ParseStatFormula,
    SuggestFormulaTokens,
    ReplaceFormula,
} from './statFormulaText.js';
import { statRowValue } from './derivedStats.js';
import { ApplyRounding } from './formulaEngine.js';

const {
    keys: KEYS,
    defaultRounding: DEFAULT_ROUNDING,
    roundingWords: ROUNDING_WORDS,
    defaultLevel: DEFAULT_LEVEL,
    derivedStats: DERIVED_STATS,
    syntax: SYNTAX,
    errorCodes: ERROR_CODES,
    suggestKinds: SUGGEST_KINDS,
    types: TYPES,
    messages: MESSAGES,
    placeholder: PLACEHOLDER,
    engineSpecKey: ENGINE_SPEC_KEY,
    emptyValue: EMPTY_VALUE,
    engineVariables: ENGINE_VARIABLES,
} = CONFIG;

/** A raw effect's quantity: the first configured quantity field holding a finite number, else 0. */
export function RawEffectQuantity(action)
{
    const field = CONFIG.rawQuantityFields.names
        .find(name => Number.isFinite(action[name]));
    return field === undefined
        ? CONFIG.emptyValue
        : action[field];
}

/** True when the action's formula is a stat-row formula (text or row), not an engine spec. */
export function IsStatFormula(formula)
{
    if (typeof formula === TYPES.text)
    {
        return !ENGINE_VARIABLES.names.includes(formula);
    }
    return Boolean(formula)
        && typeof formula === TYPES.object
        && !Array.isArray(formula)
        && !(ENGINE_SPEC_KEY in formula);
}

/** True when the action's rounding lives in its formula row, so the action carries none. */
export function FoldsActionRounding(formula)
{
    return IsStatFormula(formula) && typeof formula !== TYPES.text;
}

function derivedTerms()
{
    return Object.entries(DERIVED_STATS)
        .filter(([, entry]) => typeof entry === TYPES.object)
        .map(([id, entry]) => (
            {
                id,
                label: entry.label,
                name: entry.name,
            }
        ));
}

/** The formula vocabulary over attributes [{ id, label?, shortLabel? }] and the derived stats. */
export function ActionFormulaVocab(attributes)
{
    const attributeTerms = attributes.map(attribute => (
        {
            id: attribute.id,
            label: attribute.shortLabel ?? attribute.label ?? attribute.id,
            name: attribute.label ?? attribute.id,
        }
    ));
    const terms = [...attributeTerms, ...derivedTerms()];
    return {
        attributes: terms,
        suggest: { kinds: SUGGEST_KINDS },
        perLevelKey: KEYS.perLevel,
        baseKey: KEYS.base,
        roundingKey: KEYS.rounding,
        defaultRounding: DEFAULT_ROUNDING,
        termKeys: FormulaTermKeys({
            attributeIds: terms.map(term => term.id),
            perLevelKey: KEYS.perLevel,
        }),
        roundWords: ROUNDING_WORDS,
        errorCodes: ERROR_CODES,
        syntax: SYNTAX,
    };
}

function foldRounding(row, rounding)
{
    return rounding
        ? {
            ...row,
            [KEYS.rounding]: rounding,
        }
        : row;
}

/**
 * The stat row a formula (text or row) means, or null when text does not parse. An action-level
 * rounding is folded into the row and wins: the row is the one rounding authority.
 */
export function ActionFormulaRow(formula, vocab, rounding = null)
{
    if (typeof formula !== TYPES.text)
    {
        return foldRounding(formula, rounding);
    }
    const parsed = ParseStatFormula(formula, vocab);
    return parsed.ok
        ? foldRounding(ReplaceFormula({
            row: {},
            formula: parsed,
            vocab,
            keepAtZero: [],
        }), rounding)
        : null;
}

/** The canonical text of a formula row, e.g. "floor(1 + 2×AGI)". */
export function FormatActionFormula(row, vocab)
{
    return FormatStatFormula(ActionFormulaRow(row, vocab) ?? {}, vocab);
}

/** The formula as the text form keeps it: action rounding folded in, no zero weights. */
export function NormalizeActionFormula(formula, rounding = null)
{
    if (typeof formula === TYPES.text)
    {
        return formula;
    }
    const keepsEntry = ([key, value]) => (
        key === KEYS.rounding
            ? Boolean(value) && value !== DEFAULT_ROUNDING
            : Number.isFinite(value) && value !== EMPTY_VALUE
    );
    return Object.fromEntries(
        Object.entries(foldRounding(formula, rounding)).filter(keepsEntry),
    );
}

/** { ok: true, row } for text such as "floor(1 + 2×AGI)", else the parser's failure. */
export function ParseActionFormula(text, vocab)
{
    const parsed = ParseStatFormula(text, vocab);
    return parsed.ok
        ? {
            ok: true,
            row: ActionFormulaRow(text, vocab),
        }
        : parsed;
}

/** The formula terms and rounding words that fit at the caret: { word, start, end, items }. */
export function SuggestActionFormula(text, caret, vocab, force = false)
{
    return SuggestFormulaTokens(text, caret, vocab, force);
}

export { FormulaOf };

function derivedValues(owner)
{
    return Object.fromEntries(Object.entries(DERIVED_STATS)
        .filter(([, entry]) => typeof entry === TYPES.object)
        .map(([id, entry]) => [id, Number(owner?.[entry.ownerField])]));
}

const warned = new Set();

function warnOnce(text)
{
    if (warned.has(text))
    {
        return;
    }
    warned.add(text);
    console.warn(fill(MESSAGES.unusable, text));
}

function fill(template, text)
{
    return template.split(PLACEHOLDER).join(text);
}

/** The formula's value for the owner: every attribute, the level and the derived stats. */
export function EvaluateActionFormula(formula, owner, vocab, rounding = null)
{
    const row = ActionFormulaRow(formula, vocab, rounding);
    if (!row)
    {
        warnOnce(String(formula));
        return EMPTY_VALUE;
    }
    const level = Number.isInteger(owner?.level)
        ? owner.level
        : DEFAULT_LEVEL;
    const withBase = {
        [KEYS.base]: EMPTY_VALUE,
        ...row,
    };
    try
    {
        const { value } = statRowValue(withBase, {
            attributes: {
                ...derivedValues(owner),
                ...owner?.attributes,
            },
            level,
            statId: KEYS.base,
            lenientAttributes: true,
        });
        const mode = row[KEYS.rounding] || DEFAULT_ROUNDING;
        return ApplyRounding(value, mode);
    }
    catch (failure)
    {
        warnOnce(JSON.stringify(formula));
        return EMPTY_VALUE;
    }
}

function termProblems(row, vocab)
{
    const known = new Set(vocab.termKeys);
    return Object.entries(row).flatMap(([key, value]) =>
    {
        if (key === KEYS.rounding)
        {
            return ROUNDING_WORDS.includes(value)
                ? []
                : [fill(MESSAGES.badRounding, String(value))];
        }
        if (key !== KEYS.base && !known.has(key))
        {
            return [fill(MESSAGES.unknownTerm, key)];
        }
        return Number.isFinite(value)
            ? []
            : [fill(MESSAGES.badWeight, key)];
    });
}

function textProblems(text, vocab)
{
    const parsed = ParseStatFormula(text, vocab);
    if (parsed.ok)
    {
        return [];
    }
    return parsed.errorCode === ERROR_CODES.unknownVar
        ? [fill(MESSAGES.unknownName, parsed.detail)]
        : [fill(MESSAGES.badText, text)];
}

/** The messages for a stat formula (row or text) that could not be priced; none when sound. */
export function ActionFormulaProblems(formula, vocab)
{
    return typeof formula === TYPES.text
        ? textProblems(formula, vocab)
        : termProblems(formula, vocab);
}
