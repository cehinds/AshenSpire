import config from './searchableChoice.json' with { type: 'json' };

function valid(value)
{
    return typeof value === 'string' && value.length > 0 && value.length <= config.maximumIdLength;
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
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.includes(query)) return 2;
    return 3;
}
