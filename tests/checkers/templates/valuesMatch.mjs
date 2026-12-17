// tests/checkers/templates/valuesMatch.mjs — each item's field in the game matches its JSON.
// criteria: items, optional variants, fields [{ name, actual, expected, compare }], name.

import { isDeepStrictEqual } from 'node:util';
import TemplateConfig from './templates.json' with { type: 'json' };
import {
    CallProbe,
    FillPattern,
    RequireList,
    RequireText,
    ResolveList,
    Result,
} from './templateKit.mjs';

const ITEMS_LABEL = 'items';
const VARIANTS_LABEL = 'variants';
const FIELDS_LABEL = 'fields';
const NAME_LABEL = 'name';
const NO_VARIANT = Object.freeze({});
const COMPARISONS = TemplateConfig.comparisons;
const LIST_JOINER = TemplateConfig.words.listJoiner;
const VALUE_DETAIL = TemplateConfig.words.valueDetail;

function isNumber(value)
{
    return typeof value === 'number' && Number.isFinite(value);
}

function matchesWithin(
    actual,
    expected,
    tolerance,
)
{
    return isNumber(actual) && isNumber(expected) && Math.abs(actual - expected) <= tolerance;
}

// Each comparison in templates.json has one of these; a tolerance comparison is numeric.
function compared(
    field,
    actual,
    expected,
)
{
    return COMPARISONS[field.compare].needsTolerance
        ? matchesWithin(
            actual,
            expected,
            field.tolerance,
        )
        : isDeepStrictEqual(actual, expected);
}

function validatedField(field, index)
{
    const label = `${FIELDS_LABEL}.${index}`;
    RequireText(field?.name, `${label}.name`);
    const comparison = Object.hasOwn(COMPARISONS, field.compare)
        ? COMPARISONS[field.compare]
        : null;
    if (!comparison)
    {
        const known = Object.keys(COMPARISONS).join(LIST_JOINER);
        throw new Error(`criteria.${label}.compare must be one of ${known}`);
    }
    if (comparison.needsTolerance && !isNumber(field.tolerance))
    {
        throw new Error(`criteria.${label}.tolerance must be a number for ${field.compare}`);
    }
    return field;
}

function fieldResult(
    field,
    words,
    context,
)
{
    const fieldWords = {
        ...words,
        field: field.name,
    };
    const actual = CallProbe(
        field.actual,
        context.probes,
        fieldWords,
    );
    const expected = CallProbe(
        field.expected,
        context.probes,
        fieldWords,
    );
    const detail = FillPattern(VALUE_DETAIL, {
        actual: JSON.stringify(actual),
        expected: JSON.stringify(expected),
    });
    return Result(
        FillPattern(context.name, fieldWords),
        compared(
            field,
            actual,
            expected,
        ),
        detail,
    );
}

function variantWords(item, variant)
{
    return variant === NO_VARIANT
        ? { item }
        : {
            item,
            variant,
        };
}

export function Run({ criteria, probes })
{
    const name = RequireText(criteria.name, NAME_LABEL);
    const fields = RequireList(criteria.fields, FIELDS_LABEL).map(validatedField);
    const items = ResolveList(
        criteria.items,
        probes,
        ITEMS_LABEL,
    );
    const variants = criteria.variants === undefined
        ? [NO_VARIANT]
        : ResolveList(
            criteria.variants,
            probes,
            VARIANTS_LABEL,
        );
    const context = {
        name,
        probes,
    };
    return items.flatMap(item => variants.flatMap(variant => fields.map(field =>
        fieldResult(
            field,
            variantWords(item, variant),
            context,
        )
    )));
}
