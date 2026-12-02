import { SearchableChoice, SyncSearchableChoice } from './searchableChoice.js';

function controlLabel(select)
{
    const labelledBy = select.getAttribute('aria-labelledby');
    const text = labelledBy?.split(/\s+/)
        .map(id => select.ownerDocument.getElementById(id)?.textContent || '').join(' ').trim();
    const label = select.labels?.[0];
    const caption = label && Array.from(label.childNodes)
        .filter(node => node !== select && !node.contains?.(select))
        .map(node => node.textContent).join(' ').trim();
    return select.getAttribute('aria-label') || text || caption || select.title
        || select.name || select.id || select.selectedOptions[0]?.label;
}

function update(select)
{
    if (!select.isConnected || select.multiple || select.size > 1)
    {
        return;
    }
    if (!select.hasAttribute('data-searchable-source'))
    {
        const host = SearchableChoice(select, { label: controlLabel(select) });
        host.classList.add('studio-auto-choice');
    }
    SyncSearchableChoice(select);
}

/** A change to options or a newly mounted editor updates only its affected native choices. */
export function RefreshStudioChoices(records)
{
    if (!records)
    {
        document.querySelectorAll('select').forEach(update);
        return;
    }
    const pending = new Set();
    for (const record of records)
    {
        const select = record.target.closest?.('select');
        if (select)
        {
            pending.add(select);
        }
        if (record.type !== 'childList' || record.target.closest?.('.studio-search-list'))
        {
            continue;
        }
        for (const node of record.addedNodes)
        {
            if (node.tagName === 'SELECT')
            {
                pending.add(node);
            }
            else
            {
                node.querySelectorAll?.('select').forEach(child => pending.add(child));
            }
        }
    }
    pending.forEach(update);
}
