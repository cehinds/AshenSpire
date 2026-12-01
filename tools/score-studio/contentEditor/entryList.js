// The searchable entry list: dense one-line rows, value right-aligned, details on hover.
import { El } from './dom.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { ListTemplateValues } from './listValues.js';

const OPTION_ROLE = 'option';
const BLANK_MISSING = {
    missing: '',
};
const FOCUSABLE = '0';
const WORD_DEFAULT_KEY = 'default';
const REVEAL_NEAREST = {
    block: 'nearest',
};

export class EntryList
{
    /** `host` holds the rows; `onSelect(entry)` runs when a row is clicked. */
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

    Row(entry, selected)
    {
        const detail = this.Fill(this.section.listDetail, entry);
        const name = El('span', { className: this.classes.entryName, text: entry.Label() });
        const value = El('span', { className: this.classes.entryValue, text: this.Value(entry) });
        const row = El(
            'div',
            {
                className: this.classes.entry,
                title: detail || entry.key,
                attributes: {
                    role: OPTION_ROLE,
                    tabindex: FOCUSABLE,
                },
                on: {
                    click: () => this.onSelect(entry),
                },
            },
            [
                name,
                value,
            ],
        );
        row.classList.toggle(this.classes.selected, entry === selected);
        return row;
    }

    Matches(entry)
    {
        const haystack = `${entry.Label()} ${entry.key} ${this.Value(entry)}`.toLowerCase();
        return !this.filterText || haystack.includes(this.filterText);
    }

    Render(entries, selected)
    {
        this.rows.clear();
        const shown = entries.filter((entry) => this.Matches(entry));
        const rows = shown.map((entry) =>
        {
            const row = this.Row(entry, selected);
            this.rows.set(entry, row);
            return row;
        });
        this.entrySelect = this.EntrySelect(shown, selected);
        this.host.replaceChildren(
            this.entrySelect,
            ...rows,
        );
    }

    // The compact picker the narrow Customize pane shows instead of the rows.
    EntrySelect(entries, selected)
    {
        const options = entries.map((entry, index) => El('option', {
            text: entry.Label(),
            attributes: {
                value: String(index),
            },
        }));
        const select = El(
            'select',
            {
                className: this.classes.entrySelect,
                on: {
                    change: () => this.onSelect(entries[Number(select.value)]),
                },
            },
            options,
        );
        select.value = String(Math.max(0, entries.indexOf(selected)));
        this.shownEntries = entries;
        return select;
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
        if (this.entrySelect)
        {
            this.entrySelect.value = String(Math.max(0, this.shownEntries.indexOf(selected)));
        }
        for (const [entry, row] of this.rows)
        {
            row.classList.toggle(this.classes.selected, entry === selected);
        }
    }

    // Scrolls the list just enough to show `entry`, such as one just added at the end.
    Reveal(entry)
    {
        this.rows.get(entry)?.scrollIntoView(REVEAL_NEAREST);
    }

    /** Redraws one row's name and value after an edit. */
    Update(entry)
    {
        const row = this.rows.get(entry);
        if (!row)
        {
            return;
        }
        const fresh = this.Row(entry, entry);
        row.replaceWith(fresh);
        this.rows.set(entry, fresh);
    }
}
