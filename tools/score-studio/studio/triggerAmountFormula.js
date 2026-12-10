// The amount of an attribute action as one formula: read from the old scale and flat fields or
// from the stored formula, written as text, parsed from text, and saved as a stat-row formula (the
// passive-stat row the engine prices). A linear node saved by an earlier build still reads.
// context is { vocab, ownerId }; vocab is the action formula vocabulary.
import config from './triggerAmountFormula.json' with { type: 'json' };
import { ActionAmountParts } from '../../../src/model/triggerRuleForms.js';
import {
    ActionFormulaRow,
    IsStatFormula,
    NormalizeActionFormula,
    ParseActionFormula,
} from '../../../src/model/actionFormula.js';
import {
    FormatStatFormula,
    FormulaTerms,
} from './attributeFormulaRows.js';

const {
    node: NODE,
    variables: VARIABLES,
} = config;
const NODE_KEYS = [
    NODE.op,
    NODE.base,
    NODE.terms,
];
const NODE_TERM_KEYS = [
    NODE.variable,
    NODE.coefficient,
];
const NONE = 0;
const ONE_WEIGHT = 1;

function isNumber(value)
{
    return typeof value === config.types.number && Number.isFinite(value);
}

// Combat rounds a linear total once; a stat row rounds each term. Whole numbers agree either way.
function isWhole(value)
{
    return isNumber(value) && Number.isInteger(value);
}

// Combat binds only the owner attribute value as a live term, so only that variable converts.
function keyOfVariable(variable, context)
{
    return variable === VARIABLES.owner
        ? context.ownerId
        : null;
}

function isVariable(term)
{
    return typeof term[NODE.variable] === config.types.text;
}

function termWeight(term)
{
    return term[NODE.coefficient] ?? ONE_WEIGHT;
}

// A key the stat row cannot hold (min, max, a term's when) would be lost on save,
// so such a node stays read-only.
function hasOnlyKeys(entry, keys)
{
    return Object.keys(entry).every(key => keys.includes(key));
}

function isPlainTerm(term, context)
{
    return hasOnlyKeys(term, NODE_TERM_KEYS)
        && isVariable(term)
        && keyOfVariable(term[NODE.variable], context) !== null
        && isWhole(termWeight(term));
}

function rowFromNode(formula, context)
{
    const terms = formula[NODE.terms] ?? [];
    const base = formula[NODE.base] ?? NONE;
    const readable = formula[NODE.op] === NODE.linear
        && hasOnlyKeys(formula, NODE_KEYS)
        && isWhole(base)
        && terms.every(term => isPlainTerm(term, context));
    if (!readable)
    {
        return null;
    }
    return {
        [context.vocab.baseKey]: base,
        ...summedWeights(terms, context),
    };
}

// Combat adds every term, so repeated variables sum into one weight.
function summedWeights(terms, context)
{
    const weights = {};
    terms.forEach(term =>
    {
        const key = keyOfVariable(term[NODE.variable], context);
        weights[key] = (weights[key] ?? NONE) + termWeight(term);
    });
    return weights;
}

function rowFromOldFields(action, context)
{
    const {
        scaleByAttribute,
        scale,
        flat,
    } = ActionAmountParts(action);
    const scales = scaleByAttribute && scale !== NONE;
    if (!isWhole(flat) || (scales && !isWhole(scale)))
    {
        return null;
    }
    return {
        [context.vocab.baseKey]: flat,
        ...(scaleByAttribute
            ? { [context.ownerId]: scale }
            : {}),
    };
}

function rowFromFormula(formula, context, rounding)
{
    if (IsStatFormula(formula))
    {
        return ActionFormulaRow(formula, context.vocab, rounding);
    }
    return rowFromNode(formula, context);
}

/** The action's amount as a stat-formula row, or null when its stored formula cannot be read. */
export function AmountRow(action, context)
{
    const actionRounding = action[config.roundingKey] ?? null;
    const row = action[config.formulaKey]
        ? rowFromFormula(action[config.formulaKey], context, actionRounding)
        : rowFromOldFields(action, context);
    if (row === null)
    {
        return null;
    }
    const { roundingKey } = context.vocab;
    return {
        ...row,
        // Combat gives the action's rounding precedence over the formula's own mode.
        [roundingKey]: actionRounding ?? row[roundingKey],
    };
}

function innerText(row, vocab)
{
    const { syntax } = vocab;
    const word = row[vocab.roundingKey] || vocab.defaultRounding;
    const wrapped = FormatStatFormula(row, vocab);
    return wrapped.slice(
        word.length + syntax.wrapOpen.length,
        wrapped.length - syntax.wrapClose.length,
    );
}

// Terms first, then the flat part: "2×AGI + 1".
function termsThenBase(row, vocab)
{
    const base = row[vocab.baseKey] ?? NONE;
    const termsOnly = innerText({
        ...row,
        [vocab.baseKey]: NONE,
    }, vocab);
    const hasTerms = FormulaTerms({
        row,
        termKeys: vocab.termKeys,
    }).length > NONE;
    if (!hasTerms || base === NONE)
    {
        return hasTerms
            ? termsOnly
            : String(base);
    }
    const joiner = base < NONE
        ? vocab.syntax.joinMinus
        : vocab.syntax.joinPlus;
    return [termsOnly, joiner, String(Math.abs(base))].join(vocab.syntax.empty);
}

/** The amount as text such as "2×AGI + 1"; null when the stored formula cannot be written so. */
export function FormatAmountFormula(action, context)
{
    const row = AmountRow(action, context);
    if (row === null)
    {
        return null;
    }
    const { vocab } = context;
    const text = termsThenBase(row, vocab);
    const rounding = row[vocab.roundingKey];
    const isCustom = rounding && rounding !== vocab.defaultRounding;
    return isCustom
        ? [rounding, vocab.syntax.wrapOpen, text, vocab.syntax.wrapClose].join(vocab.syntax.empty)
        : text;
}

/** Reads amount text; { ok: true, row } or a failure with its error code. */
export function ParseAmountFormula(text, context)
{
    return ParseActionFormula(text, context.vocab);
}

/** The action with the parsed amount saved as its formula; the old amount fields are dropped. */
export function ActionWithFormula(action, parsed, context)
{
    const kept = Object.fromEntries(Object.entries(action)
        .filter(([key]) => !config.replacedKeys.includes(key))
        .filter(([key]) => key !== config.roundingKey));
    return {
        ...kept,
        [config.formulaKey]: NormalizeActionFormula(parsed.row),
    };
}
