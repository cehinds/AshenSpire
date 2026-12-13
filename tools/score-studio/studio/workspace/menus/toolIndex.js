// Resolve configured menu groups afresh so unavailable commands cannot be run from a pin.
import config from './toolFinder.json' with { type: 'json' };

function keyOf(entry)
{
    const action = entry.command ?? entry.action ?? entry.link;
    return action && [action, entry.arg ?? config.blank].join(config.separator);
}

function addSection(unique, entry, rows, name)
{
    let group = name;
    for (const row of rows)
    {
        if (row.head)
        {
            group = row.head;
        }
        if (row.run && row.label)
        {
            const key = [entry.section, row.toolId ?? row.label].join(config.separator);
            unique.set(key, { ...row, key, name, group });
        }
    }
}

/** Use the same commands, visibility and enabled state as the menu bar. */
export function CollectTools(menus, build, text)
{
    const unique = new Map();
    for (const name of config.menus)
    {
        let group = name;
        for (const entry of menus[name] ?? [])
        {
            if (entry.head)
            {
                group = text(entry.head);
            }
            if (config.sections.includes(entry.section))
            {
                addSection(unique, entry, build(entry), name);
                continue;
            }
            const key = keyOf(entry);
            if (!key || unique.has(key))
            {
                continue;
            }
            const [row] = build(entry);
            if (row?.label && (row.run || row.stateTip))
            {
                unique.set(key, { ...row, key, group, name });
            }
        }
    }
    return [...unique.values()];
}

function inScope(tool, scope, pins)
{
    if (scope === config.filters.available)
    {
        return Boolean(tool.run && !tool.unavailable);
    }
    if (scope === config.filters.pinned)
    {
        return pins.has(tool.key);
    }
    return scope === config.filters.all || tool.name === scope;
}

/** A pin occurs once. Queries match words in any order in the name, group and menu. */
export function FindTools(tools, query, pins, scope = config.filters.all)
{
    const words = query.toLowerCase().trim().split(/\s+/);
    const matches = tools.filter((tool) =>
    {
        if (!inScope(tool, scope, pins))
        {
            return false;
        }
        const path = [tool.name, tool.group, tool.label, tool.hint, tool.tip].join(config.space).toLowerCase();
        return words.every((word) => path.includes(word));
    });
    const pinned = matches.filter((tool) => pins.has(tool.key));
    const rest = matches.filter((tool) => !pins.has(tool.key));
    return [...pinned, ...rest];
}
