import config from './searchableChoice.json' with { type: 'json' };
import { SearchableChoice, SyncSearchableChoice } from './searchableChoice.js';

function controlLabel(select)
{
    const labelledBy = select.getAttribute(config.labelledByAttribute);
    const text = labelledBy?.split(/\s+/)
        .map(id => select.ownerDocument.getElementById(id)?.textContent || '').join(config.space).trim();
    const label = select.labels?.[0];
    const caption = label && Array.from(label.childNodes)
        .filter(node => node !== select && !node.contains?.(select))
        .map(node => node.textContent).join(config.space).trim();
    return select.getAttribute(config.labelAttribute) || text || caption || select.title
        || select.name || select.id || select.selectedOptions[0]?.label;
}

function update(select)
{
    if (!select.isConnected)
    {
        SyncSearchableChoice(select);
        return;
    }
    if (select.multiple || select.size > 1)
    {
        return;
    }
    if (!select.hasAttribute(config.sourceAttribute))
    {
        const host = SearchableChoice(select, { label: controlLabel(select) });
        host.classList.add(config.autoClass);
    }
    SyncSearchableChoice(select, controlLabel(select));
}

/** A change to options or a newly mounted editor updates only its affected native choices. */
export function RefreshStudioChoices(records)
{
    if (!records)
    {
        document.querySelectorAll(config.selectSelector).forEach(update);
        return;
    }
    const pending = new Set();
    for (const record of records)
    {
        const select = record.target.closest?.(config.selectSelector);
        if (select)
        {
            pending.add(select);
        }
        if (record.type !== config.childListType || record.target.closest?.(config.listSelector))
        {
            continue;
        }
        for (const node of [...record.addedNodes, ...record.removedNodes])
        {
            if (node.tagName === config.selectTag)
            {
                pending.add(node);
            }
            else
            {
                node.querySelectorAll?.(config.selectSelector).forEach(child => pending.add(child));
            }
        }
    }
    pending.forEach(update);
}
