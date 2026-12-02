import { ContentStore } from '../contentEditor/contentStore.js';
import { StatusTreatmentFilter } from '../../../src/ui/cardArtTreatmentCss.js';
import { CardArtCutout } from '../../../src/ui/cardStatusSymbols.js';
import config from './designComponents.json' with { type: 'json' };

const validId = new RegExp(config.idPattern);
const reservedIds = new Set(Object.getOwnPropertyNames(Object.prototype));

export function ComponentProblem(kind, draft, entries, artConfig)
{
    const schema = config.kinds[kind];
    if (typeof draft.id !== 'string' || !validId.test(draft.id) || reservedIds.has(draft.id))
    {
        return config.text.invalidId;
    }
    if (!draft.originalId && (Object.hasOwn(entries, draft.id)
        || (schema.layers && CardArtCutout(artConfig, draft.id))))
    {
        return config.text.duplicate;
    }
    const title = draft.value[schema.titleKey];
    if (typeof title !== 'string' || !title.trim())
    {
        return config.text.nameRequired;
    }
    const invalidChoice = schema.fields.some(field =>
    {
        const value = draft.value[field.path];
        return (field.options && !Object.hasOwn(field.options, value))
            || (field.type === 'color' && !/^#[\da-f]{6}$/i.test(value));
    });
    if (invalidChoice)
    {
        return config.text.missingChoice;
    }
    if (schema.layers && !draft.value.focal?.assetId)
    {
        return config.text.focalRequired;
    }
    const filters = [draft.value.finish];
    for (const layer of schema.layers || [])
    {
        const part = draft.value[layer] || {};
        filters.push(part.filter);
        for (const [key, [min, max]] of Object.entries(config.ranges))
        {
            if (Object.hasOwn(part, key)
                && (!Number.isFinite(part[key]) || part[key] < min || part[key] > max))
            {
                return config.text.invalidNumber;
            }
        }
    }
    return filters.some(filter => filter && !StatusTreatmentFilter(filter))
        ? config.text.invalidFilter
        : '';
}

export function UniqueComponentId(entries, prefix)
{
    let id = prefix;
    let suffix = 1;
    while (Object.hasOwn(entries, id))
    {
        suffix += 1;
        id = `${prefix}-${suffix}`;
    }
    return id;
}

export function ComponentDraft(kind, id, entries, mode)
{
    const schema = config.kinds[kind];
    const editing = mode === 'edit';
    const template = mode === 'new' ? schema.template : id;
    const source = entries[template] ?? Object.values(entries)[0];
    const value = structuredClone(source ?? schema.defaults);
    const prefix = mode === 'copy' ? id + config.text.nextId : schema.idPrefix;
    if (!editing)
    {
        value[schema.titleKey] = mode === 'copy'
            ? value[schema.titleKey] + config.text.copySuffix
            : config.text.newLabel;
    }
    return {
        id: editing ? id : UniqueComponentId(entries, prefix),
        originalId: editing ? id : null,
        original: editing ? structuredClone(source) : null,
        value,
    };
}

export class DesignCatalogStore
{
    constructor(api)
    {
        this.files = new ContentStore(api, config.indent, () => {});
        this.offline = Boolean(api.isOffline);
    }

    async Load(kind)
    {
        const schema = config.kinds[kind];
        const file = this.files.File(schema.file);
        if (file.loaded)
        {
            await file.ReloadIfClean();
        }
        return (await file.Load())[schema.map] || {};
    }

    async Save(kind, draft)
    {
        const schema = config.kinds[kind];
        const file = this.files.File(schema.file);
        const root = await file.Load();
        const entries = root[schema.map] || {};
        const problem = ComponentProblem(kind, draft, entries, root);
        if (problem)
        {
            throw new Error(problem);
        }
        if (draft.originalId && (draft.id !== draft.originalId
            || JSON.stringify(draft.original) !== JSON.stringify(entries[draft.id])))
        {
            throw new Error(config.text.conflict);
        }
        const updated = { ...entries, [draft.id]: structuredClone(draft.value) };
        file.SetValue({ ...root, [schema.map]: updated });
        let outcome;
        try
        {
            outcome = await file.Save();
        }
        catch (error)
        {
            file.SetValue(file.SavedValue());
            throw error;
        }
        if (outcome.refused)
        {
            file.SetValue(file.SavedValue());
            throw new Error(outcome.refused);
        }
        return { entries: updated, rebuildError: outcome.rebuildError };
    }
}
