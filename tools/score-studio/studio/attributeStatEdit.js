// Adding and removing a custom stat: the id a label suggests, what is wrong with a new stat, the
// table that results, and what still points at a stat. None of it touches the page.
import config from './attributeStatEdit.json' with { type: 'json' };
import { derivedStatCatalog as CATALOG } from '../../../src/content/generated/derivedStatCatalog.js';

const FIELDS = config.fields;
const ROW = config.rowFields;
const PRESENTATION = config.presentationFields;
const PROBLEMS = config.problems;
const WORD = new RegExp(config.wordPattern, config.wordFlags);
const LEADING_DIGITS = new RegExp(config.leadingDigits);
const ID_PATTERN = new RegExp(CATALOG.idPattern);
const FIRST = 0;
const REST = 1;

function capitalised(word)
{
    return word.charAt(FIRST).toUpperCase() + word.slice(REST).toLowerCase();
}

/** A camelCase id from a label: "Added Damage" becomes "addedDamage". */
export function StatIdFromLabel(label)
{
    const words = String(label ?? config.empty).match(WORD) ?? [];
    const joined = words
        .map(capitalised)
        .join(config.empty)
        .replace(LEADING_DIGITS, config.empty);
    const first = joined.charAt(FIRST).toLowerCase();
    return (first + joined.slice(REST)).slice(FIRST, config.idMaxLength);
}

/** A short label from a label: the label when it fits, else its first word cut to fit. */
export function ShortLabelFromLabel(label)
{
    const trimmed = String(label ?? config.empty).trim();
    const firstWord = trimmed.split(config.wordSplit)[FIRST];
    const short = trimmed.length <= config.shortLabelMaxLength
        ? trimmed
        : firstWord;
    return short.slice(FIRST, config.shortLabelMaxLength);
}

function reservedIds(table, attributeIds)
{
    return new Set([
        ...attributeIds,
        ...Object.keys(CATALOG.wired),
        ...Object.keys(table?.rules ?? {}),
    ]);
}

function isFiniteNumber(value)
{
    return typeof value === typeof REST && Number.isFinite(value);
}

function hasFeed(fields)
{
    return Boolean(fields[FIELDS.feedTarget]);
}

function idProblem(fields, table, attributeIds)
{
    const id = fields[FIELDS.id];
    if (!id)
    {
        return PROBLEMS.missing;
    }
    if (!ID_PATTERN.test(id))
    {
        return PROBLEMS.badId;
    }
    return reservedIds(table, attributeIds).has(id)
        ? PROBLEMS.taken
        : null;
}

/**
 * What is wrong with the new stat, by field name: a missing label, short label or note, an id
 * that is empty, badly formed or taken, and a feed amount that is not a number. Empty when sound.
 */
export function NewStatProblems({
    fields,
    table,
    attributeIds,
})
{
    const problems = {};
    [
        FIELDS.label,
        FIELDS.shortLabel,
        FIELDS.note,
    ].forEach(name =>
    {
        if (!String(fields[name] ?? config.empty).trim())
        {
            problems[name] = PROBLEMS.missing;
        }
    });
    const idIssue = idProblem(fields, table, attributeIds);
    if (idIssue)
    {
        problems[FIELDS.id] = idIssue;
    }
    if (hasFeed(fields) && !isFiniteNumber(fields[FIELDS.feedPer]))
    {
        problems[FIELDS.feedPer] = PROBLEMS.badPer;
    }
    return problems;
}

function nextOrder(table)
{
    const orders = Object.values(table.presentation ?? {})
        .map(entry => entry.order)
        .filter(Number.isInteger);
    return orders.length
        ? Math.max(...orders) + config.orderStep
        : config.firstOrder;
}

function newRowFor(fields)
{
    return hasFeed(fields)
        ? {
            ...config.newRow,
            [ROW.feeds]: {
                [ROW.feedTarget]: fields[FIELDS.feedTarget],
                [ROW.feedPer]: fields[FIELDS.feedPer],
            },
        }
        : { ...config.newRow };
}

function presentationFor(fields, table)
{
    return {
        [PRESENTATION.label]: fields[FIELDS.label].trim(),
        [PRESENTATION.shortLabel]: fields[FIELDS.shortLabel].trim(),
        [PRESENTATION.order]: nextOrder(table),
        [PRESENTATION.group]: fields[FIELDS.group],
        [PRESENTATION.disclosure]: fields[FIELDS.disclosure],
        [PRESENTATION.sense]: fields[FIELDS.note].trim(),
        [PRESENTATION.note]: config.authoringNote,
    };
}

/** The table with the new stat's row and presentation added; the input table is not changed. */
export function WithStatAdded({
    table,
    fields,
})
{
    const id = fields[FIELDS.id];
    return {
        ...table,
        rules: {
            ...table.rules,
            [id]: newRowFor(fields),
        },
        presentation: {
            ...table.presentation,
            [id]: presentationFor(fields, table),
        },
    };
}

/** The table without the stat's row and presentation; the input table is not changed. */
export function WithStatRemoved({
    table,
    statId,
})
{
    const without = record => Object.fromEntries(
        Object.entries(record ?? {}).filter(([id]) => id !== statId),
    );
    return {
        ...table,
        rules: without(table.rules),
        presentation: without(table.presentation),
    };
}

function mentionsWord(text, statId)
{
    return (text.match(WORD) ?? []).includes(statId);
}

function collectReferences(value, statId, path, found)
{
    if (typeof value === typeof statId)
    {
        if (mentionsWord(value, statId))
        {
            found.push({
                kind: config.referenceKinds.formula,
                path,
            });
        }
        return;
    }
    if (Object(value) !== value)
    {
        return;
    }
    Object.entries(value).forEach(([key, child]) =>
    {
        const isStatKey = config.statKeys.includes(key) && child === statId;
        const childPath = [...path, key];
        if (isStatKey)
        {
            found.push({
                kind: config.referenceKinds.stat,
                path: childPath,
            });
            return;
        }
        collectReferences(child, statId, childPath, found);
    });
}

/**
 * What in the attributes still mentions the stat: a trigger formula that names it, or a stat
 * reference. Each is { attributeId, kind, path }. Content outside the attributes is not read.
 */
export function StatReferences({
    statId,
    attributes,
})
{
    return attributes.flatMap(attribute =>
    {
        const found = [];
        collectReferences(attribute.triggeredRules ?? [], statId, [], found);
        return found.map(reference => (
            {
                attributeId: attribute.id,
                ...reference,
            }
        ));
    });
}

/** The fields a dialog form holds, read from its FormData; the feed amount is a number. */
export function StatFieldsFromForm(formData)
{
    const fields = Object.fromEntries(Object.values(FIELDS).map(name => [
        name,
        String(formData.get(name) ?? config.empty),
    ]));
    return {
        ...fields,
        [FIELDS.feedPer]: fields[FIELDS.feedPer] === config.empty
            ? Number.NaN
            : Number(fields[FIELDS.feedPer]),
    };
}
