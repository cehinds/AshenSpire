// The ruleset-10 vocabulary of derived-stat rows: custom ids, the enabled switch and feeds.
// Every word, pattern and message is read from the derived-stat catalog.
import { derivedStatCatalog as catalog } from '../content/generated/derivedStatCatalog.js';
import { KnownAttributeIds } from './attributeCatalog.js';

const WIRED = catalog.wired;
const WIRED_IDS = Object.keys(WIRED);
const MODE = catalog.disableModes;
const PROBLEMS = catalog.problems;
const ID_PATTERN = new RegExp(catalog.idPattern);
const PLACEHOLDER = /\{(\w+)\}/g;

/** Every row field the custom ruleset adds, whatever the table's version. */
export const ROW_SWITCH_FIELDS = Object.freeze([...catalog.rowSwitchFields]);

function isPlainObject(value)
{
    return value?.constructor === Object;
}

function say(template, values)
{
    return template.replace(PLACEHOLDER, (placeholder, name) => String(values[name]));
}

function addProblem(out, spec, values)
{
    out.push({
        path: say(spec.path, values),
        msg: say(spec.msg, values),
    });
}

/**
 * True when a table of this ruleset may carry custom rows, enabled and feeds.
 * @param {number} rulesetVersion The table's ruleset version.
 * @returns {boolean} Whether the custom vocabulary is legal.
 */
export function CustomRulesEnabled(rulesetVersion)
{
    return (Number(rulesetVersion) || 0) >= catalog.customRulesetVersion;
}

/**
 * The rule ids of a table that are not wired stats; none before the custom ruleset.
 * @param {object} table A derived-stat rules table or snapshot.
 * @returns {string[]} The custom ids, in table order.
 */
export function CustomRuleIdsOf(table)
{
    if (!CustomRulesEnabled(table?.rulesetVersion) || !isPlainObject(table.rules))
    {
        return [];
    }

    return Object.keys(table.rules).filter(id => !WIRED_IDS.includes(id));
}

/**
 * The row fields that only the custom ruleset adds to a rule row.
 * @param {number} rulesetVersion The table's ruleset version.
 * @returns {string[]} Extra legal row fields.
 */
export function RowSwitchFields(rulesetVersion)
{
    return CustomRulesEnabled(rulesetVersion) ? catalog.rowSwitchFields : [];
}

/**
 * The presentation fields that only the custom ruleset adds.
 * @param {number} rulesetVersion The table's ruleset version.
 * @returns {string[]} Extra legal presentation fields.
 */
export function PresentationExtraFields(rulesetVersion)
{
    return CustomRulesEnabled(rulesetVersion) ? catalog.presentationFields : [];
}

/**
 * The added presentation fields that must be non-empty text when present.
 * @param {number} rulesetVersion The table's ruleset version.
 * @returns {string[]} Field names.
 */
export function PresentationTextFields(rulesetVersion)
{
    return CustomRulesEnabled(rulesetVersion) ? catalog.presentationText : [];
}

function reservedIds(attributeIds)
{
    return new Set([
        ...attributeIds,
        ...KnownAttributeIds(),
        ...WIRED_IDS,
    ]);
}

function customIdProblems(out, id, path, attributeIds)
{
    const values = {
        path,
        id,
        pattern: catalog.idPattern,
    };

    if (!ID_PATTERN.test(id))
    {
        addProblem(out, PROBLEMS.badId, values);
        return;
    }

    if (reservedIds(attributeIds).has(id))
    {
        addProblem(out, PROBLEMS.idCollision, values);
    }
}

function feedsProblems(out, feeds, path)
{
    const values = {
        path,
        targets: catalog.feedTargets.join(catalog.listSeparator),
    };

    if (!isPlainObject(feeds))
    {
        addProblem(out, PROBLEMS.feedsShape, values);
        return;
    }

    for (const key of Object.keys(feeds))
    {
        if (!catalog.feedsFields.includes(key))
        {
            addProblem(out, PROBLEMS.unknownFeedsField, { path, key });
        }
    }

    if (!catalog.feedTargets.includes(feeds.target))
    {
        addProblem(out, PROBLEMS.feedsTarget, values);
    }

    if (!Number.isFinite(feeds.per))
    {
        addProblem(out, PROBLEMS.feedsPer, values);
    }
}

function floorProblems(out, id, row, path)
{
    const floor = catalog.floors[id];

    if (floor === undefined)
    {
        return;
    }

    const values = {
        path,
        id,
        floor,
    };
    const isHeldAtBase = row.enabled === false;

    if (isHeldAtBase && !(row.base >= floor))
    {
        addProblem(out, PROBLEMS.floorBase, values);
    }

    if (Number.isFinite(row.max) && row.max < floor)
    {
        addProblem(out, PROBLEMS.floorMax, values);
    }
}

function switchProblems(out, id, row, path)
{
    const wired = WIRED[id];
    const values = {
        path,
        id,
        mode: wired?.disable,
    };

    if (row.enabled !== undefined && row.enabled !== true && row.enabled !== false)
    {
        addProblem(out, PROBLEMS.enabledType, values);
    }
    else if (row.enabled !== undefined && wired && wired.disable !== MODE.base)
    {
        addProblem(out, PROBLEMS.enabledMode, values);
    }

    if (row.feeds === undefined)
    {
        return;
    }

    if (wired)
    {
        addProblem(out, PROBLEMS.feedsWired, values);
        return;
    }

    feedsProblems(out, row.feeds, path);
}

/**
 * Problems with custom ids and the enabled and feeds fields of a custom-ruleset table.
 * @param {object} table A derived-stat rules table or snapshot.
 * @param {string[]} attributeIds The attribute ids a custom id may not take.
 * @returns {{path: string, msg: string}[]} Named problems; empty before the custom ruleset.
 */
export function CustomRowProblems(table, attributeIds = [])
{
    const out = [];

    if (!CustomRulesEnabled(table?.rulesetVersion) || !isPlainObject(table.rules))
    {
        return out;
    }

    for (const [id, row] of Object.entries(table.rules))
    {
        const path = say(catalog.rowPath, { id });

        if (!WIRED[id])
        {
            customIdProblems(out, id, path, attributeIds);
        }

        if (isPlainObject(row))
        {
            switchProblems(out, id, row, path);
            floorProblems(out, id, row, path);
        }
    }

    return out;
}
