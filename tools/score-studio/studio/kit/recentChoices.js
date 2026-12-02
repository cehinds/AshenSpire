import config from './searchableChoice.json' with { type: 'json' };

function valid(value)
{
    return typeof value === config.valueType && value.length > 0 && value.length <= config.maximumIdLength;
}

export function RecentChoiceIds(group)
{
    try
    {
        const ids = JSON.parse(localStorage.getItem(config.recentPrefix + group));
        return Array.isArray(ids) ? ids.filter(valid).slice(0, config.recentLimit) : [];
    }
    catch
    {
        return [];
    }
}

export function RememberChoice(group, id)
{
    if (!valid(id) || !valid(group))
    {
        return;
    }
    try
    {
        const recent = [id, ...RecentChoiceIds(group).filter(other => other !== id)];
        localStorage.setItem(config.recentPrefix + group, JSON.stringify(recent.slice(0, config.recentLimit)));
    }
    catch
    {
        // The chooser also works with unavailable or full browser storage.
    }
}

export function ChoiceRank(label, query)
{
    const name = label.toLowerCase();
    if (name === query)
    {
        return config.ranks.exact;
    }
    if (name.startsWith(query))
    {
        return config.ranks.prefix;
    }
    if (name.includes(query))
    {
        return config.ranks.contains;
    }
    return config.ranks.other;
}
