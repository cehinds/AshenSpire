// The pure side of saving one attribute: is it changed, what the save sends, what an export holds
// and how an imported file is read. None of it touches the page.
import config from './attributeSaveModel.json' with { type: 'json' };
import { GovernedStats } from './attributeGovernedStats.js';

const DOCUMENT = config.document;
const NOT_FOUND = -1;

function savedEntry(baselineAttributes, id)
{
    return baselineAttributes?.find(entry => entry.id === id);
}

/** True when the attribute differs from its saved entry, or has none yet. */
export function IsAttributeDirty(baselineAttributes, attribute)
{
    const saved = savedEntry(baselineAttributes, attribute.id);
    return !saved || JSON.stringify(saved) !== JSON.stringify(attribute);
}

/** The ids of every attribute in the list that differs from its saved entry. */
export function DirtyAttributeIds(baselineAttributes, attributes)
{
    return attributes
        .filter(attribute => IsAttributeDirty(baselineAttributes, attribute))
        .map(attribute => attribute.id);
}

function orderOf(attributes)
{
    return new Map(attributes.map(entry => [entry.id, entry.order]));
}

// A reordered list saves every row's order together, so the saved orders never repeat.
function withDraftOrders(saved, draftAttributes)
{
    const draftOrders = orderOf(draftAttributes ?? []);
    const reordered = saved.some(entry => (
        draftOrders.has(entry.id) && draftOrders.get(entry.id) !== entry.order
    ));
    return reordered
        ? saved.map(entry => (
            draftOrders.has(entry.id)
                ? {
                    ...entry,
                    order: draftOrders.get(entry.id),
                }
                : entry
        ))
        : saved;
}

/**
 * The saved list with this attribute's draft swapped in; a new attribute goes on the end. When
 * the draft list's orders differ from the saved ones, every row takes its draft order.
 */
export function SingleAttributeSave(baselineAttributes, attribute, draftAttributes = null)
{
    const saved = baselineAttributes ?? [];
    const index = saved.findIndex(entry => entry.id === attribute.id);
    const swapped = index === NOT_FOUND
        ? [...saved, attribute]
        : saved.map((entry, position) => (
            position === index
                ? attribute
                : entry
        ));
    return withDraftOrders(swapped, draftAttributes);
}

/** The attribute and the stat weights it governs, as one importable document. */
export function AttributeExportDocument(attribute, rules)
{
    const governs = Object.fromEntries(
        GovernedStats(rules, attribute.id).map(statId => [statId, rules[statId][attribute.id]]),
    );
    return {
        [DOCUMENT.kindField]: DOCUMENT.kind,
        [DOCUMENT.attributeField]: attribute,
        [DOCUMENT.governsField]: governs,
    };
}

function parsedJson(text)
{
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return undefined;
    }
}

function isRecord(value)
{
    return value !== null && typeof value === typeof {} && !Array.isArray(value);
}

/**
 * Reads an imported file: a bare attribute or an export document. The attribute keeps the id of
 * the row it lands on; `check(attribute)` returns a message or null. Gives { attribute, governs }
 * or { problem }.
 */
export function ReadAttributeImport(text, currentId, check)
{
    const parsed = parsedJson(text);
    if (parsed === undefined)
    {
        return { problem: config.problems.notJson };
    }
    const isDocument = isRecord(parsed) && parsed[DOCUMENT.kindField] === DOCUMENT.kind;
    const body = isDocument
        ? parsed[DOCUMENT.attributeField]
        : parsed;
    if (!isRecord(body))
    {
        return { problem: config.problems.notObject };
    }
    const attribute = {
        ...body,
        id: currentId,
    };
    const message = check(attribute);
    if (message)
    {
        return { problem: message };
    }
    return {
        attribute,
        governs: isDocument
            ? parsed[DOCUMENT.governsField] ?? {}
            : {},
    };
}
