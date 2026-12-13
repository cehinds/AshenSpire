import config from './desk.json' with { type: 'json' };

const { words } = config;
const strings = list => Array.isArray(list)
    ? [...new Set(list.filter(item => typeof item === typeof '' && item))]
    : [];

export function DeskSettings(saved, pins)
{
    const modes = [...config.sets.map(set => set.id), config.pinned];
    return {
        mode: modes.includes(saved?.mode) ? saved.mode : config.defaultMode,
        hidden: saved?.hidden === true,
        recent: strings(saved?.recent).slice(0, config.maxRecent),
        pins: strings(pins),
    };
}

export function Shortcuts(settings)
{
    return config.sets.find(set => set.id === settings.mode)?.items ?? settings.pins;
}

export function Remember(settings, key)
{
    return [key, ...settings.recent.filter(id => id !== key)].slice(0, config.maxRecent);
}

export function SourceTool(section)
{
    return {
        key: config.sourcePrefix + section.id,
        label: section.label || section.id,
        name: words.data,
        group: section.group || section.label || section.id,
        source: section.file ?? section.folder,
        category: section.group || words.data,
        fields: Array.isArray(section.fields)
            ? section.fields.flatMap(field => [field?.path, field?.label]).join(config.space)
            : '',
        section: section.id,
    };
}

export function ObjectTool(project, entry)
{
    const identity = [project, entry.kind, entry.id].map(encodeURIComponent).join(config.separator);
    return {
        key: config.objectPrefix + identity,
        label: entry.name || entry.id,
        name: words.object,
        group: [entry.kind, entry.cls, entry.id].filter(Boolean).join(config.join),
        object: entry,
    };
}

export function Groups()
{
    return [
        { id: config.all, label: words.all },
        { id: config.objects, label: words.objects },
        { id: config.pinned, label: words.pins },
        { id: config.recent, label: words.recent },
        ...config.sets,
        { id: config.sections, label: words.sections },
        { id: config.layout, label: words.layouts },
        { id: config.templates, label: words.templates },
    ];
}

function priority(row, terms)
{
    const label = (config.titles[row.key] ?? row.label).toLowerCase();
    if (label === terms.join(config.space))
    {
        return config.ranks.exact;
    }
    if (terms.every(term => label.includes(term)))
    {
        return config.ranks.name;
    }
    if (row.fields?.toLowerCase().includes(terms.join(config.space)))
    {
        return config.ranks.field;
    }
    return 0;
}

export function FilterTools(index, settings, group, query, category)
{
    const terms = query.toLowerCase().trim().split(/\s+/);
    const selected = group === config.pinned ? settings.pins
        : group === config.recent ? settings.recent
            : config.sets.find(item => item.id === group)?.items;
    const rows = selected
        ? selected.map(key => index.get(key)).filter(Boolean)
        : [...index.values()];
    const matches = rows.filter(row =>
    {
        if (group === config.templates && !row.template)
        {
            return false;
        }
        if (group === config.objects && !row.object)
        {
            return false;
        }
        if (group === config.all && !query.trim() && row.object)
        {
            return false;
        }
        if (group === config.sections && (!row.section || (category && row.category !== category)))
        {
            return false;
        }
        if (group === config.layout && !row.key.startsWith(config.layout + config.separator))
        {
            return false;
        }
        const path = [config.titles[row.key], row.label, row.group, row.name, row.source, row.key, row.fields];
        const text = path.join(config.space).toLowerCase();
        return terms.every(term => text.includes(term));
    });
    if (!query.trim() || selected)
    {
        return matches;
    }
    return matches.sort((a, b) => priority(b, terms) - priority(a, terms));
}
