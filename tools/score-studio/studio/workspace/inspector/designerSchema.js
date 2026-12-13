// A new layout starts with the live object's schema. Only a field's presentation can change.
// Its source, code path, permission checks and mutation always belong to the existing editor.
import config from './inspectorDesigner.json' with { type: 'json' };
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { CreateDesign, LoadDesign } from './designerModel.js';

const { fields } = layout.scopes;
const { words } = config;

function checkKeys(entry, keys)
{
    if (!entry || typeof entry !== typeof {} || Array.isArray(entry))
    {
        throw new Error(words.invalid);
    }
    for (const key of Object.keys(entry))
    {
        if (!keys.includes(key))
        {
            throw new Error([words.unknownOption, key].join(config.separator));
        }
    }
}

function sectionId(draft, label)
{
    if (!label.trim())
    {
        return '';
    }
    const known = draft.sections.find(row => row.label === label.trim());
    if (known)
    {
        return known.id;
    }
    const id = config.prefix + (draft.sections.length + 1);
    draft.sections.push({ id, label: label.trim() });
    return id;
}

function buildRows(draft, scope, entries)
{
    if (!Array.isArray(entries) || !Object.hasOwn(draft.groups, scope))
    {
        throw new Error(words.invalid);
    }
    const known = new Map(draft.groups[scope].map(row => [row.id, row]));
    const shown = entries.map(item =>
    {
        const entry = typeof item === typeof '' ? { id: item } : item;
        checkKeys(entry, scope === fields ? config.fieldKeys : config.sectionKeys);
        if (!known.has(entry.id))
        {
            throw new Error([words.unknownProperty, entry.id].join(config.separator));
        }
        const row = { ...known.get(entry.id), hidden: false, ...entry };
        known.delete(row.id);
        if (scope === fields)
        {
            if (typeof row.section !== typeof '')
            {
                throw new Error(words.invalid);
            }
            row.section = sectionId(draft, row.section);
            if (Number.isFinite(row.value))
            {
                row.value = String(row.value);
            }
        }
        return row;
    });
    return [...shown, ...[...known.values()].map(row => ({ ...row, hidden: true }))];
}

/** Generates an editable starter based on the current object, independent of saved layouts. */
export function InspectorSchema(context)
{
    const draft = CreateDesign(context, true);
    const schema = {};
    for (const [scope, rows] of Object.entries(draft.groups))
    {
        schema[scope] = rows.map(({ id, label }) => scope === fields
            ? { id, alias: label, section: '', control: '' }
            : { id, mode: '' });
    }
    return { kind: draft.kind, schema };
}

/** Accepts compact schemas or the existing, lossless export. Neither mutates the input. */
export function ReadInspector(context, source)
{
    if (!source?.schema)
    {
        return LoadDesign(context, source);
    }
    checkKeys(source, config.schemaKeys);
    const scopes = Object.keys(context.defaults);
    checkKeys(source.schema, scopes);
    if (context.kind !== source.kind || !Object.keys(source.schema).length)
    {
        throw new Error(words.invalid);
    }
    const draft = CreateDesign(context, true);
    for (const [scope, entries] of Object.entries(source.schema))
    {
        draft.groups[scope] = buildRows(draft, scope, entries);
    }
    return LoadDesign(context, draft);
}
