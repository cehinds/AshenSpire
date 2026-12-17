// src/model/formulaEngine.js — deterministic, zero-eval JSON-driven math formula evaluator
// supporting composable arithmetic, linear combinations, clamping, rounding, conditional
// branches, policy aggregation, and data-driven UI box geometry rules.
import { formulaEngineConfig } from '../content/generated/formulaEngineConfig.js';

const {
    numbers: NUMS,
    flags: FLAGS,
    emptyString: EMPTY_STR,
    ops: OPS,
    roundingModes: ROUNDING,
    comparisons: CMP,
    policies: POLICIES,
} = formulaEngineConfig;

function safeNumber(value, fallback = NUMS.zero)
{
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

/** Applies a JSON-configured rounding mode (`floor` | `ceil` | `round` | `none`) with optional scale. */
export function ApplyRounding(
    value,
    mode = ROUNDING.none,
    scale = null,
)
{
    const raw = safeNumber(value);
    const hasScale = Number.isFinite(scale) && scale > NUMS.zero;
    const scaled = hasScale ? raw * scale : raw;
    let rounded = scaled;
    if (mode === ROUNDING.floor)
    {
        rounded = Math.floor(scaled);
    }
    else if (mode === ROUNDING.ceil)
    {
        rounded = Math.ceil(scaled);
    }
    else if (mode === ROUNDING.round)
    {
        rounded = Math.round(scaled);
    }
    return hasScale ? rounded / scale : rounded;
}

function evaluateCondition(cond, vars)
{
    if (!cond || typeof cond !== 'object')
    {
        return FLAGS.no;
    }
    const left = EvaluateFormula(cond.left ?? cond.var, vars);
    const right = EvaluateFormula(cond.right ?? cond.value, vars);
    if (cond.op === CMP.gt)
    {
        return left > right;
    }
    if (cond.op === CMP.gte)
    {
        return left >= right;
    }
    if (cond.op === CMP.lt)
    {
        return left < right;
    }
    if (cond.op === CMP.lte)
    {
        return left <= right;
    }
    if (cond.op === CMP.eq)
    {
        return left === right;
    }
    if (cond.op === CMP.neq)
    {
        return left !== right;
    }
    if (cond.op === CMP.truthy)
    {
        return Boolean(vars?.[cond.var]);
    }
    if (cond.op === CMP.falsy)
    {
        return !vars?.[cond.var];
    }
    return FLAGS.no;
}

/**
 * Evaluates a JSON formula specification against a `vars` lookup map.
 * - number -> returned directly
 * - string -> variable lookup in `vars`
 * - object -> `{ op, ... }` node evaluated recursively
 */
export function EvaluateFormula(spec, vars = {})
{
    if (typeof spec === 'number')
    {
        return Number.isFinite(spec) ? spec : NUMS.zero;
    }
    if (typeof spec === 'string')
    {
        return safeNumber(vars?.[spec], NUMS.zero);
    }
    if (!spec || typeof spec !== 'object')
    {
        return NUMS.zero;
    }

    const op = spec.op;
    if (op === OPS.const)
    {
        return safeNumber(spec.value, NUMS.zero);
    }
    if (op === OPS.var)
    {
        const raw = vars?.[spec.name];
        const fallback = spec.default !== undefined
            ? EvaluateFormula(spec.default, vars)
            : NUMS.zero;
        return safeNumber(raw, fallback);
    }

    const args = Array.isArray(spec.args)
        ? spec.args.map(child => EvaluateFormula(child, vars))
        : [];

    if (op === OPS.add)
    {
        return args.reduce((sum, val) => sum + val, NUMS.zero);
    }
    if (op === OPS.sub)
    {
        if (args.length === NUMS.zero)
        {
            return NUMS.zero;
        }
        return args
            .slice(NUMS.one)
            .reduce((acc, val) => acc - val, args[NUMS.zero]);
    }
    if (op === OPS.mul)
    {
        return args.reduce((prod, val) => prod * val, NUMS.one);
    }
    if (op === OPS.div)
    {
        if (args.length === NUMS.zero)
        {
            return NUMS.zero;
        }
        return args.slice(NUMS.one).reduce((acc, denom) =>
        {
            if (denom === NUMS.zero)
            {
                return safeNumber(spec.onZero, NUMS.zero);
            }
            return acc / denom;
        }, args[NUMS.zero]);
    }
    if (op === OPS.mod)
    {
        const left = args[NUMS.zero] ?? NUMS.zero;
        const right = args[NUMS.one] ?? NUMS.one;
        return right === NUMS.zero ? NUMS.zero : left % right;
    }
    if (op === OPS.min)
    {
        return args.length > NUMS.zero ? Math.min(...args) : NUMS.zero;
    }
    if (op === OPS.max)
    {
        return args.length > NUMS.zero ? Math.max(...args) : NUMS.zero;
    }
    if (op === OPS.pow)
    {
        const base = args[NUMS.zero] ?? NUMS.zero;
        const exp = args[NUMS.one] ?? NUMS.one;
        return base ** exp;
    }
    if (op === OPS.abs)
    {
        return Math.abs(EvaluateFormula(spec.expr ?? args[NUMS.zero], vars));
    }
    if (op === OPS.round)
    {
        const raw = EvaluateFormula(spec.expr ?? args[NUMS.zero], vars);
        const scale = spec.scale !== undefined
            ? EvaluateFormula(spec.scale, vars)
            : null;
        return ApplyRounding(raw, spec.mode || ROUNDING.round, scale);
    }
    if (op === OPS.clamp)
    {
        let val = EvaluateFormula(spec.expr, vars);
        if (spec.min !== undefined)
        {
            val = Math.max(EvaluateFormula(spec.min, vars), val);
        }
        if (spec.max !== undefined)
        {
            val = Math.min(EvaluateFormula(spec.max, vars), val);
        }
        return val;
    }
    if (op === OPS.if)
    {
        const branch = evaluateCondition(spec.cond, vars)
            ? spec.then
            : spec.else;
        return EvaluateFormula(branch, vars);
    }
    if (op === OPS.linear)
    {
        let total = spec.base !== undefined
            ? EvaluateFormula(spec.base, vars)
            : NUMS.zero;
        for (const term of spec.terms || [])
        {
            if (term.when && !evaluateCondition(term.when, vars))
            {
                continue;
            }
            const termVal = EvaluateFormula(term.value ?? term.var, vars);
            const coeff = term.coeff !== undefined
                ? EvaluateFormula(term.coeff, vars)
                : NUMS.one;
            total += termVal * coeff;
        }
        if (spec.min !== undefined)
        {
            total = Math.max(EvaluateFormula(spec.min, vars), total);
        }
        if (spec.max !== undefined)
        {
            total = Math.min(EvaluateFormula(spec.max, vars), total);
        }
        if (spec.rounding)
        {
            const scale = spec.scale !== undefined
                ? EvaluateFormula(spec.scale, vars)
                : null;
            return ApplyRounding(total, spec.rounding, scale);
        }
        return total;
    }
    return NUMS.zero;
}

/**
 * Aggregates `{ id, value }` numeric entries using a JSON-configured merge policy
 * (`max` | `min` | `sum` | `average` | `weighted` | `first` | `last` | `reset`).
 */
export function EvaluatePolicyAggregate({
    entries,
    policy = POLICIES.max,
    weights = null,
    defaultValue = NUMS.zero,
    defaultWeight = NUMS.one,
    integer = FLAGS.yes,
    precisionScale = null,
})
{
    const finish = val => (
        integer
            ? Math.round(val)
            : ApplyRounding(val, ROUNDING.round, precisionScale)
    );
    if (policy === POLICIES.reset)
    {
        return finish(safeNumber(defaultValue, NUMS.zero));
    }
    if (!Array.isArray(entries) || entries.length === NUMS.zero)
    {
        return finish(safeNumber(defaultValue, NUMS.zero));
    }
    let result = NUMS.zero;
    if (policy === POLICIES.sum)
    {
        result = entries.reduce((acc, item) => acc + safeNumber(item.value), NUMS.zero);
    }
    else if (policy === POLICIES.average)
    {
        const total = entries.reduce((acc, item) => acc + safeNumber(item.value), NUMS.zero);
        result = total / entries.length;
    }
    else if (policy === POLICIES.min)
    {
        result = Math.min(...entries.map(item => safeNumber(item.value)));
    }
    else if (policy === POLICIES.first)
    {
        result = safeNumber(entries[NUMS.zero].value);
    }
    else if (policy === POLICIES.last)
    {
        result = safeNumber(entries[entries.length - NUMS.one].value);
    }
    else if (policy === POLICIES.weighted && weights && typeof weights === 'object')
    {
        let weightedSum = NUMS.zero;
        let totalWeight = NUMS.zero;
        for (const item of entries)
        {
            const rawWeight = Number(weights[item.id]);
            const safeWeight = Number.isFinite(rawWeight) && rawWeight >= NUMS.zero
                ? rawWeight
                : safeNumber(defaultWeight, NUMS.one);
            weightedSum += safeNumber(item.value) * safeWeight;
            totalWeight += safeWeight;
        }
        result = totalWeight > NUMS.zero
            ? weightedSum / totalWeight
            : Math.max(...entries.map(item => safeNumber(item.value)));
    }
    else
    {
        result = Math.max(...entries.map(item => safeNumber(item.value)));
    }
    return finish(result);
}

/**
 * Evaluates an ordered JSON list of box-layout rules (`matchSlot` / `matchPrefix`)
 * with formula expressions for `x`, `y`, `width`, `height`, `zIndex`, and `anchor`.
 */
export function EvaluateBoxRules({
    rules,
    fallbackRule,
    slot,
    vars = {},
})
{
    const slotText = String(slot || EMPTY_STR);
    const matched = (rules || []).find(rule =>
    {
        if (rule.matchSlot && slotText === rule.matchSlot)
        {
            return FLAGS.yes;
        }
        if (rule.matchPrefix && slotText.startsWith(rule.matchPrefix))
        {
            return FLAGS.yes;
        }
        return FLAGS.no;
    }) || fallbackRule;

    const localVars = { ...vars };
    if (matched.locals && typeof matched.locals === 'object')
    {
        for (const [name, expr] of Object.entries(matched.locals))
        {
            localVars[name] = EvaluateFormula(expr, localVars);
        }
    }

    return {
        x: EvaluateFormula(matched.x, localVars),
        y: EvaluateFormula(matched.y, localVars),
        width: EvaluateFormula(matched.width, localVars),
        height: EvaluateFormula(matched.height, localVars),
        anchor: matched.anchor,
        zIndex: EvaluateFormula(matched.zIndex, localVars),
    };
}
