// What the calculator's editable numbers read and write on the page: the stored weight, the total
// a typed value would give, and the one edit that writes it into the formula bindings' draft.
import {
    resolvedRuleRow,
    statRowValue,
} from '../../../src/model/derivedStats.js';
import { CalcEditRow } from './calcEditModel.js';
import { ShowCalcTotal } from './calcInlineEdit.js';

function rowOf(state, statId)
{
    return state.derivedStatRules.rules[statId];
}

function totalFor(context, statId, row)
{
    const { state } = context;
    const draft = {
        ...state.derivedStatRules,
        rules: {
            ...state.derivedStatRules.rules,
            [statId]: row,
        },
    };
    const resolved = resolvedRuleRow(draft, statId, state.calcClass);
    return statRowValue(resolved, {
        attributes: state.calcAttrs,
        level: state.calcLevel,
        statId,
        lenientAttributes: context.lenient,
    }).value;
}

function editedRow(context, statId, key, value)
{
    return CalcEditRow({
        row: rowOf(context.state, statId),
        key,
        value,
        keepAtZero: context.keepAtZero,
    });
}

/**
 * context: state (the Attributes tab's), keepAtZero (term keys that stay as a zero), lenient (read a missing attribute as 0), and
 * apply(rows), the same writer the formula bindings use, which is one undo step.
 */
export function CreateCalcEditHandlers(context)
{
    return {
        current: (statId, key) => rowOf(context.state, statId)[key],
        preview: (card, statId, key, value) =>
        {
            const row = editedRow(context, statId, key, value);
            ShowCalcTotal(card, totalFor(context, statId, row));
        },
        commit: (statId, key, value) =>
        {
            context.apply({ [statId]: editedRow(context, statId, key, value) });
        },
    };
}
