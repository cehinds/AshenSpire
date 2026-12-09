// The collapsible single-column entry list: each entry renders as a full-width accordion card
// whose header shows a chevron, title, and right-aligned value, and expands its form inline.
import { El } from './dom.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { ListTemplateValues } from './listValues.js';
import { DomTag, DomAttr } from '../studio/kit/dom.js';

const OPTION_ROLE = 'option';
const BLANK_MISSING = {
    missing: '',
};
const FOCUSABLE = '0';
const WORD_DEFAULT_KEY = 'default';
const REVEAL_NEAREST = {
    block: 'nearest',
};
const CARD_CLASS = 'ce-accordion-card';
const CARD_OPEN_CLASS = 'is-open';
const CHEVRON_CLASS = 'ce-accordion-chevron';
const BODY_CLASS = 'ce-accordion-body';
const CHEVRON_OPEN = '▾';
const CHEVRON_CLOSED = '▸';
const TOGGLE_KEYS = ['Enter', ' '];

export class EntryList
{
    /** `host` holds the accordion cards; `onSelect(entry | null)` runs on header toggle. */
    constructor({
        host,
        section,
        ui,
        onSelect,
    })
    {
        this.host = host;
        this.section = section;
        this.classes = ui.classes;
        this.onSelect = onSelect;
        this.rows = new Map();
        this.cards = new Map();
        this.shownEntries = [];
        this.selected = null;
        this.filterText = '';
    }

    /** A list template filled from the entry; tokens the entry lacks show as nothing. */
    Fill(template, entry)
    {
        if (!template)
        {
            return '';
        }
        return FillTemplate(
            template,
            this.Worded(ListTemplateValues(this.section.listValues, entry)),
            BLANK_MISSING,
        ).trim();
    }

    // `listWords` shows a key's stored value as a word, such as true as "on"; `default` covers
    // a missing value or one without its own word.
    Worded(value)
    {
        const words = this.section.listWords;
        if (!words)
        {
            return value;
        }
        const worded = {
            ...value,
        };
        for (const [key, byValue] of Object.entries(words))
        {
            worded[key] = byValue[String(value?.[key])] ?? byValue[WORD_DEFAULT_KEY];
        }
        return worded;
    }

    Value(entry)
    {
        return this.Fill(this.section.listValue, entry);
    }

    ToggleEntry(entry)
    {
        const canCollapse = this.shownEntries.length > 1;
        if (entry === this.selected && canCollapse)
        {
            this.onSelect(null);
            return;
        }
        this.onSelect(entry);
    }

    Chevron(isOpen)
    {
        return El(DomTag.Span, {
            className: CHEVRON_CLASS,
            text: isOpen
                ? CHEVRON_OPEN
                : CHEVRON_CLOSED,
            attributes: {
                'aria-hidden': 'true',
            },
        });
    }

    Header(entry, isOpen)
    {
        const detail = this.Fill(this.section.listDetail, entry);
        const chevron = this.Chevron(isOpen);
        const name = El(DomTag.Span, { className: this.classes.entryName, text: entry.Label() });
        const value = El(
            DomTag.Span,
            {
                className: this.classes.entryValue,
                text: this.Value(entry),
            },
        );
        const header = El(
            DomTag.Div,
            {
                className: this.classes.entry,
                title: detail || entry.key,
                attributes: {
                    role: OPTION_ROLE,
                    tabindex: FOCUSABLE,
                    'aria-expanded': String(isOpen),
                },
                on: {
                    click: () => this.ToggleEntry(entry),
                    keydown: (event) => this.OnHeaderKey(event, entry),
                },
            },
            [
                chevron,
                name,
                value,
            ],
        );
        header.classList.toggle(this.classes.selected, isOpen);
        return {
            header,
            chevron,
            name,
            value,
        };
    }

    OnHeaderKey(event, entry)
    {
        if (TOGGLE_KEYS.includes(event.key))
        {
            event.preventDefault();
            this.ToggleEntry(entry);
        }
    }

    Card(entry, selected)
    {
        const isOpen = entry === selected;
        const headerParts = this.Header(entry, isOpen);
        const body = El(DomTag.Div, {
            className: BODY_CLASS,
        });
        body.hidden = !isOpen;
        const card = El(
            DomTag.Div,
            {
                className: CARD_CLASS,
            },
            [
                headerParts.header,
                body,
            ],
        );
        card.classList.toggle(CARD_OPEN_CLASS, isOpen);
        return {
            card,
            ...headerParts,
            body,
        };
    }

    Matches(entry)
    {
        const haystack = `${entry.Label()} ${entry.key} ${this.Value(entry)}`.toLowerCase();
        return !this.filterText || haystack.includes(this.filterText);
    }

    Render(entries, selected)
    {
        this.rows.clear();
        this.cards.clear();
        this.selected = selected;
        const shown = entries.filter((entry) => this.Matches(entry));
        this.shownEntries = shown;
        const elements = shown.map((entry) =>
        {
            const parts = this.Card(entry, selected);
            this.rows.set(entry, parts.header);
            this.cards.set(entry, parts);
            return parts.card;
        });
        this.host.replaceChildren(...elements);
    }

    Filter(
        text,
        entries,
        selected,
    )
    {
        this.filterText = text.trim().toLowerCase();
        this.Render(entries, selected);
    }

    MarkSelected(selected)
    {
        this.selected = selected;
        for (const [entry, parts] of this.cards)
        {
            const isOpen = entry === selected;
            parts.card.classList.toggle(CARD_OPEN_CLASS, isOpen);
            parts.header.classList.toggle(this.classes.selected, isOpen);
            parts.header.setAttribute(DomAttr.ariaExpanded, String(isOpen));
            parts.chevron.textContent = isOpen
                ? CHEVRON_OPEN
                : CHEVRON_CLOSED;
            parts.body.hidden = !isOpen;
        }
    }

    /** Places the active form container inline inside `entry`'s expanded accordion body. */
    AttachForm(entry, formContainer)
    {
        if (!formContainer)
        {
            return false;
        }
        const parts = entry
            ? this.cards.get(entry)
            : null;
        if (!parts)
        {
            formContainer.hidden = true;
            return false;
        }
        formContainer.hidden = false;
        parts.body.hidden = false;
        if (formContainer.parentNode !== parts.body)
        {
            parts.body.replaceChildren(formContainer);
        }
        return true;
    }

    // Scrolls the accordion card into view, such as when picked from the search dropdown.
    Reveal(entry)
    {
        const parts = this.cards.get(entry);
        (parts?.card ?? this.rows.get(entry))?.scrollIntoView(REVEAL_NEAREST);
    }

    /** Updates one card header's name and value in place without detaching its inline form. */
    Update(entry)
    {
        const parts = this.cards.get(entry);
        if (!parts)
        {
            return;
        }
        const detail = this.Fill(this.section.listDetail, entry);
        parts.header.title = detail || entry.key;
        parts.name.textContent = entry.Label();
        parts.value.textContent = this.Value(entry);
    }
}
