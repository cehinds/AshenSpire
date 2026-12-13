// Cross-check displayed controls against the active formula vocabulary and the actual effect.
// A numeric amount alone is insufficient (funded effects, for example, require a constant).
import {
    contentBundle,
    DescribeFormula,
    FORMULA_OPS,
    idSetProblems,
    tagContextProblems,
    validateEffects,
    ValidateTriggerEffect,
    VocabEntries,
    VOCAB_KINDS,
} from '../../../engineAdapter.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import debug from '../rules/debug.json' with { type: 'json' };
import config from './inspectorDesigner.json' with { type: 'json' };

const { effects } = inspector;
const { words } = config;
const docs = VocabEntries(VOCAB_KINDS.values);
let context;

function validationContext()
{
    if (!context)
    {
        const result = {};
        idSetProblems(contentBundle, () => {}, result);
        tagContextProblems(contentBundle, () => {}, result);
        context = result.vctx;
    }
    return context;
}

function checkShape(node)
{
    if (Number.isFinite(node))
    {
        return;
    }
    if (!FORMULA_OPS.includes(node?.f) || config.constraints.some(key =>
        Object.hasOwn(node, key) && !Number.isFinite(node[key])))
    {
        throw new Error(words.invalidAmount);
    }
    if (node.min > node.max)
    {
        throw new Error(words.invalidRange);
    }
    if (Array.isArray(node.args))
    {
        node.args.forEach(checkShape);
    }
    if (node.base !== undefined)
    {
        checkShape(node.base);
    }
}

/** Returns a validated, detached amount. Throws the engine's own validation message. */
export function CheckedAmount(source, expression)
{
    checkShape(expression);
    const issues = [];
    const err = (path, message) => issues.push([path, message].join(config.space));
    const vctx = { ...validationContext(), err };
    const changed = { ...source.effect, amount: expression };
    if (source.trigger)
    {
        ValidateTriggerEffect(changed, config.triggerPath, vctx);
    }
    else
    {
        validateEffects([changed], config.effectPath, vctx);
    }
    if (issues.length)
    {
        throw new Error(issues.join(config.separator));
    }
    return structuredClone(expression);
}

/** Conversion starts with a neutral addition, preserving the original authored amount. */
export function AsFormula(amount)
{
    return Number.isFinite(amount)
        ? { f: config.arithmetic, args: [amount, config.neutral] }
        : structuredClone(amount);
}

/** Real effects only. Never surface a formula option for a fixed-only count or stack. */
export function SupportsFormula(source, count)
{
    if (!source.effect || count?.field !== effects.amountField)
    {
        return false;
    }
    try
    {
        CheckedAmount(source, AsFormula(source.effect.amount));
        return true;
    }
    catch
    {
        return false;
    }
}

/** Each entry uses the same palette and argument defaults as Rule Lab. */
export function AmountOperations(binding)
{
    return docs.filter(row => FORMULA_OPS.includes(row.id)
        && Object.hasOwn(debug.examples, row.id)
        && (!binding || config.bindingKeys.includes(row.id)))
        .map(row => ({
            value: row.id,
            label: config.operationNames[row.id] ?? row.id,
            hint: row.words,
        }));
}

/** Resolves current structured expression arguments without evaluating scripts. */
export function AmountTemplate(operation, original)
{
    const example = structuredClone(debug.examples[operation]);
    const replace = item => item === debug.valueToken ? structuredClone(original) : item;
    if (example.args)
    {
        example.args = example.args.map(replace);
    }
    if (example.base !== undefined)
    {
        example.base = replace(example.base);
    }
    return { f: operation, ...example };
}

/** Includes every nested combat property, independent of whether it has plain-language text. */
export function AmountInputs(expression)
{
    const reads = new Set();
    function inspect(node)
    {
        if (!node?.f)
        {
            return;
        }
        if (node.of || config.bindingKeys.includes(node.f))
        {
            const values = config.attrKeys.map(key => node[key]).flat();
            reads.add([node.of, node.f, ...values].filter(Boolean).join(config.separator));
        }
        node.args?.forEach(inspect);
        inspect(node.base);
    }
    inspect(expression);
    return {
        text: DescribeFormula(expression) ?? JSON.stringify(expression),
        reads: [...reads],
    };
}
