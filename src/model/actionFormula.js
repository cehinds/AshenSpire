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
    engineSpecKey: ENGINE_SPEC_KEY,
    emptyValue: EMPTY_VALUE,
    engineVariables: ENGINE_VARIABLES,
} = CONFIG;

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

/** The stat row a formula (text or row) means, or null when text does not parse. */
export function ActionFormulaRow(formula, vocab)
{
    if (typeof formula !== TYPES.text)
    {
        return formula;
    }
    const parsed = ParseStatFormula(formula, vocab);
    return parsed.ok
        ? ReplaceFormula({
            row: {},
            formula: parsed,
            vocab,
            keepAtZero: [],
        })
        : null;
}

/** The canonical text of a formula row, e.g. "floor(1 + 2×AGI)". */
export function FormatActionFormula(row, vocab)
{
    return FormatStatFormula(ActionFormulaRow(row, vocab) ?? {}, vocab);
}

/** The formula as the text form keeps it: no zero weights, no default rounding. */
export function NormalizeActionFormula(formula)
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
    return Object.fromEntries(Object.entries(formula).filter(keepsEntry));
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

/** The formula's value for the owner: every attribute, the level and the derived stats. */
export function EvaluateActionFormula(formula, owner, vocab)
{
    const row = ActionFormulaRow(formula, vocab);
    if (!row)
    {
        return EMPTY_VALUE;
    }
    const level = Number.isInteger(owner?.level)
        ? owner.level
        : DEFAULT_LEVEL;
    const withBase = {
        [KEYS.base]: EMPTY_VALUE,
        ...row,
    };
    return statRowValue(withBase, {
        attributes: {
            ...derivedValues(owner),
            ...owner?.attributes,
        },
        level,
        statId: KEYS.base,
        lenientAttributes: true,
    }).value;
}
