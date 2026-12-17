import config from './inspectorDesigner.json' with { type: 'json' };
import bar from './propertyBar.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { ArrangeGroups, LayoutFor } from './propertyLayoutModel.js';

const { form, modes, controls, words } = config;
const { fields } = layout.scopes;
const fallback = new Map();
const valid = (choices, value) => choices.some(choice => choice.value === value);
const libraryKey = kind => config.libraryKey + JSON.stringify(kind);

function read(key, initial)
{
    return fallback.get(key) ?? ReadStoredJson(key, initial);
}

function write(key, value)
{
    fallback.set(key, value);
    WriteStoredJson(key, value);
    return JSON.stringify(ReadStoredJson(key, null)) === JSON.stringify(value);
}

function unique(rows)
{
    const ids = rows.map(row => row.id);
    return new Set(ids).size === rows.length;
}

/** Only numbers support ordered comparisons. Every comparison uses actual property values. */
export function ConditionsFor(id)
{
    const spec = inspector.basics.fields.find(row => row.id === id);
    return config.conditions.filter(row => !row.numeric || spec?.kind === config.number);
}

function satisfied(test, actual, expected)
{
    if (actual == null)
    {
        return false;
    }
    if (test === config.equal || test === config.different)
    {
        return (String(actual) === expected) === (test === config.equal);
    }
    const threshold = Number(expected);
    if (!Number.isFinite(threshold) || !Number.isFinite(actual))
    {
        return false;
    }
    switch (test)
    {
        case config.below:
            return actual < threshold;
        case config.above:
            return actual > threshold;
        case config.atMost:
            return actual <= threshold;
        case config.atLeast:
            return actual >= threshold;
        default:
            return false;
    }
}

function acceptsField(row, ids, sections)
{
    const spec = inspector.basics.fields.find(entry => entry.id === row.id);
    return spec
        && config.fields.every(key => typeof row[key] === typeof '')
        && typeof row.essential === typeof true
        && typeof row.favorite === typeof true
        && sections.has(row.section)
        && valid(controls, row.control)
        && (!row.control || spec.kind === config.number)
        && valid(ConditionsFor(row.when), row.test)
        && typeof row.value === typeof ''
        && typeof row.when === typeof ''
        && (!row.when || (ids.has(row.when) && row.when !== row.id && row.value.trim()));
}

function acceptsGroups(groups, context, sections)
{
    return Object.entries(context.groups).every(([scope, entries]) =>
    {
        const rows = groups?.[scope];
        if (!Array.isArray(rows) || !rows.every(row => row?.id) || !unique(rows))
        {
            return false;
        }
        const ids = new Set(entries.map(entry => entry.id));
        return rows.every(row => typeof row.hidden === typeof true && (scope === fields
            ? acceptsField(row, ids, sections)
            : (!row.mode || valid(modes, row.mode))
                && (row.category === undefined || row.category === ''
                    || valid(bar.categories, row.category))));
    });
}

function extras(row)
{
    return {
        ...row,
        alias: '',
        tip: '',
        description: '',
        section: '',
        control: '',
        essential: !config.defaultExtras.includes(row.id),
        favorite: false,
        when: '',
        test: config.equal,
        value: '',
    };
}

function restore(rows, preferences)
{
    return rows.map(row =>
    {
        const own = preferences.find(entry => entry.id === row.id);
        return { ...row, ...own, id: row.id, label: row.label, hidden: row.hidden };
    });
}

/** Reads the shared mode and applies a section's optional override. */
export function InspectorMode(override)
{
    const choice = override || read(config.modeKey, config.initial);
    return valid(modes, choice)
        ? choice
        : config.initial;
}

/** Persists the shared mode outside game files and per-workspace layouts. */
export function SetInspectorMode(mode)
{
    return valid(modes, mode) && write(config.modeKey, mode);
}

/** Reads personal layouts shared by all workspaces inspecting the same kind. */
export function LibraryFor(kind)
{
    const entries = read(libraryKey(kind), []);
    return Array.isArray(entries)
        ? structuredClone(entries.filter(entry => entry?.name && entry?.design))
        : [];
}

/** Commits named layouts along with the user's visual layout draft. */
export function SaveLibrary(kind, entries)
{
    return write(libraryKey(kind), structuredClone(entries));
}

/** Builds an isolated personal draft on top of the current docking and parts preferences. */
export function CreateDesign(context, reset = false)
{
    const { workspace, kind, columns } = context;
    const saved = reset
        ? null
        : LayoutFor(workspace, kind).design;
    const groups = {};
    const current = reset
        ? context.defaults
        : context.groups;
    for (const [scope, rows] of Object.entries(current))
    {
        const initial = scope === fields
            ? rows.map(extras)
            : rows.map(row => ({ ...row, mode: '' }));
        groups[scope] = restore(initial, saved?.groups?.[scope] ?? []);
    }
    return {
        version: form.schemaVersion,
        kind,
        groups,
        sections: structuredClone(saved?.sections ?? []),
        columns: reset
            ? columns?.initial
            : columns?.value,
        width: reset
            ? inspector.basics.defaultLabelWidth
            : columns?.width || saved?.width || inspector.basics.defaultLabelWidth,
    };
}

/** Reports malformed layouts before they reach a card or browser preferences. */
export function DesignProblem(design, context)
{
    const sections = design?.sections;
    if (design?.version !== form.schemaVersion || design.kind !== context.kind
        || !Array.isArray(sections) || !sections.every(row => typeof row?.id === typeof ''
            && row.id && typeof row.label === typeof '') || !unique(sections))
    {
        return words.invalid;
    }
    const names = sections.map(row => row.label.trim().toLowerCase());
    if (names.includes('') || new Set(names).size !== names.length)
    {
        return words.invalidGroup;
    }
    const checks = design.groups?.[fields];
    if (Array.isArray(checks) && checks.some(row => row?.when
        && config.conditions.find(choice => choice.value === row.test)?.numeric
        && (typeof row.value !== typeof '' || !row.value.trim()
            || !Number.isFinite(Number(row.value)))))
    {
        return words.invalidThreshold;
    }
    const sectionIds = new Set(['', ...sections.map(row => row.id)]);
    if (!acceptsGroups(design.groups, context, sectionIds)
        || !Number.isFinite(design.width)
        || design.width < form.widthMin || design.width > form.widthMax
        || (context.columns && !valid(context.columns.choices, design.columns)))
    {
        return words.invalid;
    }
    const groups = Object.keys(context.groups)
        .filter(scope => scope !== fields)
        .flatMap(scope => design.groups[scope]);
    return groups.length && groups.every(row => row.hidden)
        ? layout.words.invalid
        : '';
}

/** Resolves a reusable layout against present fields and their current localized names. */
export function LoadDesign(context, design)
{
    const issue = DesignProblem(design, context);
    if (issue)
    {
        throw new Error(issue);
    }
    const draft = CreateDesign(context, true);
    for (const [scope, rows] of Object.entries(draft.groups))
    {
        const saved = design.groups[scope];
        draft.groups[scope] = restore(ArrangeGroups(rows, saved), saved);
    }
    draft.sections = structuredClone(design.sections);
    draft.columns = design.columns;
    draft.width = design.width;
    return draft;
}

/** Moves a field between sections or changes the order within any one group. */
export function PlaceBefore(rows, id, before, section)
{
    const moving = rows.find(row => row.id === id);
    if (!moving || id === before)
    {
        return rows;
    }
    const result = rows.filter(row => row !== moving);
    const slot = result.findIndex(row => row.id === before);
    const placed = section === undefined
        ? moving
        : { ...moving, section };
    result.splice(slot < 0 ? result.length : slot, 0, placed);
    return result;
}

/** Evaluates declarative conditions against actual field values, including hidden dependencies. */
export function VisibleProperties(rows, preferences, mode, valueOf)
{
    const byId = new Map(preferences.map(row => [row.id, row]));
    return rows.flatMap(row =>
    {
        const own = byId.get(row.id) ?? extras(row);
        if (mode === config.essential && !own.essential && !own.favorite)
        {
            return [];
        }
        if (own.when && !satisfied(own.test, valueOf(own.when), own.value))
        {
            return [];
        }
        return [{
            ...row,
            label: own.alias || row.label,
            tip: own.tip || row.tip,
            display: own,
        }];
    });
}
