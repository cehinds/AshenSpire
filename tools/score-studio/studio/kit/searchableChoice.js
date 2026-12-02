import { DomEvent, KeyName } from './dom.js';
import { ChoiceRank, RecentChoiceIds, RememberChoice } from './recentChoices.js';
import ui from './searchableChoice.json' with { type: 'json' };

let sequence = 0;
const widgets = new WeakMap();

function selectedLabel(select)
{
    return select.selectedOptions[0]?.label ?? '';
}

function searchText(option, termsFor)
{
    return [
        option.label,
        option.value,
        option.parentElement?.label,
        ...(termsFor?.(option.value) || []),
    ].join(' ').toLowerCase();
}

function indexedOptions(select, termsFor)
{
    return Array.from(select.options)
        .filter(option => !option.hidden && !option.disabled && !option.parentElement?.disabled)
        .map(option => ({ option, text: searchText(option, termsFor) }));
}

function choiceRows(list, matches, recent)
{
    const doc = list.ownerDocument;
    const fragment = doc.createDocumentFragment();
    let lastGroup;
    matches.forEach((option, index) =>
    {
        const group = recent.has(option.value) ? ui.recentLabel
            : option.parentElement?.tagName === 'OPTGROUP' && option.parentElement.label;
        if (group && group !== lastGroup)
        {
            const heading = doc.createElement('span');
            heading.className = ui.choiceGroupClass;
            heading.textContent = group;
            fragment.append(heading);
        }
        lastGroup = group;
        const row = doc.createElement('span');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(option.selected));
        row.dataset.choiceIndex = String(index);
        row.id = list.id + '-' + index;
        row.textContent = option.label;
        fragment.append(row);
    });
    if (!matches.length)
    {
        const empty = doc.createElement('span');
        empty.setAttribute('role', 'status');
        empty.textContent = ui.empty;
        fragment.append(empty);
    }
    list.replaceChildren(fragment);
}

function placeList(list, input)
{
    const rect = input.getBoundingClientRect();
    const viewport = input.ownerDocument.documentElement;
    const margin = ui.viewportMargin;
    const below = viewport.clientHeight - rect.bottom - margin;
    const above = rect.top - margin;
    const upward = below < ui.maximumMenuHeight && above > below;
    const available = upward ? above : below;
    const preferred = Math.max(rect.width, ui.minimumMenuWidth);
    const width = Math.min(preferred, viewport.clientWidth - 2 * margin);
    const left = Math.min(rect.left, viewport.clientWidth - width - margin);
    list.style.width = width + 'px';
    list.style.left = Math.max(margin, left) + 'px';
    list.style.maxHeight = Math.max(0, Math.min(available, ui.maximumMenuHeight)) + 'px';
    list.style.bottom = upward ? viewport.clientHeight - rect.top + 'px' : 'auto';
    list.style.top = upward ? 'auto' : rect.bottom + 'px';
}

// Card edits may rebuild their inspector synchronously or on the next frame.
function retainFocus(input)
{
    const doc = input.ownerDocument;
    if (doc.activeElement !== input)
    {
        return;
    }
    const ancestors = [];
    for (let node = input.parentElement; node; node = node.parentElement)
    {
        ancestors.push(node);
    }
    const restore = () =>
    {
        if (input.isConnected || doc.activeElement !== doc.body)
        {
            return;
        }
        for (const root of ancestors.filter(node => node.isConnected))
        {
            const fields = Array.from(root.querySelectorAll(ui.focusSelector));
            const next = fields.find(field => field.dataset.choiceFocus === input.dataset.choiceFocus
                && !field.disabled && field.getClientRects().length);
            if (next)
            {
                next.focus({ preventScroll: true });
                return;
            }
        }
    };
    queueMicrotask(restore);
    doc.defaultView.requestAnimationFrame(restore);
}

/** Keeps the native select as the committed value and opens a searchable list for editing. */
export function SearchableChoice(select, { label, termsFor, focusKey, allowNew = false } = {})
{
    if (widgets.has(select))
    {
        return widgets.get(select).host;
    }
    const doc = select.ownerDocument;
    const host = doc.createElement('span');
    host.className = 'studio-search-choice';
    const input = doc.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.disabled = select.disabled;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-label', label || select.getAttribute('aria-label') || select.name);
    input.dataset.choiceFocus = focusKey || select.id || input.getAttribute('aria-label');
    const list = doc.createElement('span');
    list.id = ui.listIdPrefix + ++sequence;
    list.className = 'studio-search-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', input.getAttribute('aria-label'));
    list.setAttribute('popover', 'manual');
    list.hidden = true;
    input.setAttribute('aria-controls', list.id);
    select.replaceWith(host);
    select.dataset.searchableSource = '';
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    host.append(input, select, list);
    input.value = selectedLabel(select);
    let queryText = "";
    let matches = [];
    let choices = [];
    let active = -1;
    let popupEvents;
    let recent = new Map();
    const sync = () =>
    {
        if (!select.isConnected)
        {
            if (select.parentElement !== host)
            {
                close();
                host.remove();
            }
            return;
        }
        if (select.parentElement !== host && select.isConnected)
        {
            select.replaceWith(host);
            host.append(select);
        }
        const hidden = select.hidden || select.style.display === ui.hiddenDisplay
            || select.classList.contains(ui.hiddenClass);
        if (hidden || select.disabled)
        {
            close();
        }
        if (host.hidden !== hidden)
        {
            host.hidden = hidden;
        }
        if (input.disabled !== select.disabled)
        {
            input.disabled = select.disabled;
        }
        if (!list.hidden)
        {
            choices = indexedOptions(select, termsFor);
            draw(queryText);
        }
        if (list.hidden && input.value !== selectedLabel(select))
        {
            input.value = selectedLabel(select);
        }
    };
    widgets.set(select, { host, sync, input });
    sync();
    select.addEventListener(DomEvent.Focus, () => input.focus({ preventScroll: true }));

    function highlight(index)
    {
        const prior = list.querySelector('[data-active]');
        prior?.removeAttribute('data-active');
        active = index;
        const row = list.querySelector('[data-choice-index="' + index + '"]');
        if (!row)
        {
            input.removeAttribute('aria-activedescendant');
            return;
        }
        row.dataset.active = '';
        input.setAttribute('aria-activedescendant', row.id);
        row.scrollIntoView?.({ block: 'nearest' });
    }

    function draw(query)
    {
        queryText = query;
        const words = query.toLowerCase().trim().split(/\s+/);
        matches = choices.filter(choice => words.every(word => choice.text.includes(word)))
            .map(choice => choice.option);
        const term = words.join(' ');
        const rank = option => term ? ChoiceRank(option.label, term) : 0;
        matches.sort((first, second) => rank(first) - rank(second)
            || (recent.get(first.value) ?? Infinity) - (recent.get(second.value) ?? Infinity));
        choiceRows(list, matches, term ? new Map() : recent);
        const selected = query ? -1 : matches.indexOf(select.selectedOptions[0]);
        highlight(selected < 0 && matches.length ? 0 : selected);
    }

    function close()
    {
        popupEvents?.abort();
        if (!list.hidden)
        {
            list.hidePopover?.();
        }
        list.hidden = true;
        list.replaceChildren();
        matches = [];
        choices = [];
        input.value = selectedLabel(select);
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    }

    function open()
    {
        if (!list.hidden || select.disabled || host.hidden)
        {
            return;
        }
        list.hidden = false;
        list.showPopover?.();
        input.setAttribute('aria-expanded', 'true');
        placeList(list, input);
        choices = indexedOptions(select, termsFor);
        recent = new Map(RecentChoiceIds(input.dataset.choiceFocus).map((id, index) => [id, index]));
        draw('');
        input.select();
        const win = doc.defaultView;
        popupEvents = new win.AbortController();
        const reposition = () => placeList(list, input);
        win.addEventListener('resize', reposition, { signal: popupEvents.signal });
        doc.addEventListener('scroll', reposition, { capture: true, signal: popupEvents.signal });
    }

    function commit(option)
    {
        if (option)
        {
            RememberChoice(input.dataset.choiceFocus, option.value);
        }
        if (!option && allowNew && input.value.trim())
        {
            option = new Option(input.value.trim(), input.value.trim());
            select.add(option);
        }
        const changed = option && select.value !== option.value;
        if (option)
        {
            select.value = option.value;
        }
        close();
        if (changed)
        {
            retainFocus(input);
            const EventType = doc.defaultView.Event;
            select.dispatchEvent(new EventType(DomEvent.Input, { bubbles: true }));
            select.dispatchEvent(new EventType(DomEvent.Change, { bubbles: true }));
        }
    }

    function onKey(event)
    {
        if (event.isComposing)
        {
            return;
        }
        if (event.key === KeyName.ArrowDown || event.key === KeyName.ArrowUp)
        {
            event.preventDefault();
            event.stopPropagation();
            const wasClosed = list.hidden;
            open();
            if (!wasClosed && matches.length)
            {
                const step = event.key === KeyName.ArrowDown ? 1 : -1;
                highlight(Math.max(0, Math.min(matches.length - 1, active + step)));
            }
        }
        else if (event.key === KeyName.Enter || (event.key === KeyName.Escape && !list.hidden))
        {
            event.preventDefault();
            event.stopPropagation();
            if (event.key === KeyName.Escape)
            {
                close();
            }
            else if (list.hidden)
            {
                open();
            }
            else
            {
                commit(matches[active]);
            }
        }
    }

    input.addEventListener(DomEvent.Click, open);
    input.addEventListener(DomEvent.Focus, () => input.select());
    input.addEventListener(DomEvent.Blur, close);
    input.addEventListener(DomEvent.KeyDown, onKey);
    input.addEventListener(DomEvent.Input, event =>
    {
        event.stopPropagation();
        const query = input.value;
        open();
        input.setSelectionRange(input.selectionEnd, input.selectionEnd);
        draw(query);
    });
    input.addEventListener(DomEvent.Change, event => event.stopPropagation());
    select.addEventListener(DomEvent.Change, () =>
    {
        input.value = selectedLabel(select);
    });
    list.addEventListener('pointerdown', event =>
    {
        if (event.target.closest('[data-choice-index]'))
        {
            event.preventDefault();
        }
    });
    list.addEventListener(DomEvent.Click, event =>
    {
        const row = event.target.closest('[data-choice-index]');
        if (row)
        {
            event.preventDefault();
            commit(matches[Number(row.dataset.choiceIndex)]);
        }
    });
    list.addEventListener(DomEvent.Toggle, () =>
    {
        if (!list.matches(':popover-open'))
        {
            popupEvents?.abort();
        }
    });
    return host;
}

export function SyncSearchableChoice(select, label)
{
    const widget = widgets.get(select);
    if (widget && label)
    {
        widget.input.setAttribute(ui.labelAttribute, label);
        widget.host.querySelector(ui.listSelector)?.setAttribute(ui.labelAttribute, label);
    }
    widget?.sync();
}
