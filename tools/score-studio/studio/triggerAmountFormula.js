// The amount of an attribute action as one formula: read from the old scale and flat fields or
// from the stored formula node, written as text, parsed from text, and saved as the engine's
// linear formula node. context is { vocab, ownerId }; vocab is the passive-stat formula vocabulary.
import config from './triggerAmountFormula.json' with { type: 'json' };
import { ActionAmountParts } from '../../../src/model/triggerRuleForms.js';
import {
    FormatStatFormula,
    FormulaTerms,
    ParseStatFormula,
} from './attributeFormulaRows.js';

const {
    node: NODE,
    variables: VARIABLES,
} = config;
const NONE = 0;
const ONE_WEIGHT = 1;

function isNumber(value)
{
    return typeof value === config.types.number && Number.isFinite(value);
}

function keyOfVariable(variable, context)
{
    const keyByVariable = {
        [VARIABLES.owner]: context.ownerId,
        [VARIABLES.level]: context.vocab.perLevelKey,
    };
    return keyByVariable[variable] ?? variable;
}

function variableOfKey(key, context)
{
    const variableByKey = {
        [context.ownerId]: VARIABLES.owner,
        [context.vocab.perLevelKey]: VARIABLES.level,
    };
    return variableByKey[key] ?? key;
}

function isVariable(term)
{
    return typeof term[NODE.variable] === config.types.text;
}

function termWeight(term)
{
    return term[NODE.coefficient] ?? ONE_WEIGHT;
}

function rowFromNode(formula, context)
{
    const terms = formula[NODE.terms] ?? [];
    const base = formula[NODE.base] ?? NONE;
    const readable = formula[NODE.op] === NODE.linear
        && isNumber(base)
        && terms.every(term => isVariable(term) && isNumber(termWeight(term)));
    if (!readable)
    {
        return null;
    }
    return {
        [context.vocab.baseKey]: base,
        ...Object.fromEntries(terms.map(term => [
            keyOfVariable(term[NODE.variable], context),
            termWeight(term),
        ])),
    };
}

function rowFromOldFields(action, context)
{
    const {
        scaleByAttribute,
        scale,
        flat,
    } = ActionAmountParts(action);
    return {
        [context.vocab.baseKey]: flat,
        ...(scaleByAttribute
            ? { [context.ownerId]: scale }
            : {}),
    };
}

/** The action's amount as a stat-formula row, or null when its stored formula is not linear. */
export function AmountRow(action, context)
{
    const row = action[config.formulaKey]
        ? rowFromNode(action[config.formulaKey], context)
        : rowFromOldFields(action, context);
    return row === null
        ? null
        : {
            ...row,
            [context.vocab.roundingKey]: action[config.roundingKey],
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

/** Reads amount text; { ok: true, base, terms, rounding } or a failure with its error code. */
export function ParseAmountFormula(text, context)
{
    return ParseStatFormula(text, context.vocab);
}

function nodeOf(parsed, context)
{
    return {
        [NODE.op]: NODE.linear,
        [NODE.base]: parsed.base,
        [NODE.terms]: Object.entries(parsed.terms)
            .filter(([, weight]) => weight !== NONE)
            .map(([key, weight]) => (
                {
                    [NODE.variable]: variableOfKey(key, context),
                    [NODE.coefficient]: weight,
                }
            )),
    };
}

/** The action with the parsed amount saved as its formula; the old amount fields are dropped. */
export function ActionWithFormula(action, parsed, context)
{
    const kept = Object.fromEntries(Object.entries(action)
        .filter(([key]) => !config.replacedKeys.includes(key)));
    return {
        ...kept,
        [config.formulaKey]: nodeOf(parsed, context),
        ...(parsed.rounding
            ? { [config.roundingKey]: parsed.rounding }
            : {}),
    };
}
