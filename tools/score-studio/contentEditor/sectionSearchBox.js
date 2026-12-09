// Unified Google/YouTube-style searchable dropdown combobox for Game Rules:
// replaces the separate section <select> and entry Search <input> with one live autocomplete field.
import config from './sectionSearchBox.json' with { type: 'json' };
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

const {
    scores,
    numbers,
    keys,
    itemKinds,
    classes,
    text: words,
    attributes: attrs,
} = config;

function normalized(value)
{
    return String(value ?? '').trim().toLowerCase();
}

function scoreMatch(label, meta, query)
{
    if (!query)
    {
        return scores.prefix;
    }
    const lowerLabel = normalized(label);
    if (lowerLabel.startsWith(query))
    {
        return scores.prefix;
    }
    const wordStart = lowerLabel.split(/[\s/_-]+/).some((part) => part.startsWith(query));
    if (wordStart)
    {
        return scores.wordStart;
    }
    if (lowerLabel.includes(query))
    {
        return scores.labelContains;
    }
    if (normalized(meta).includes(query))
    {
        return scores.metaContains;
    }
    return scores.none;
}

/**
 * Splits `label` into plain and matched spans for live autocomplete bold highlighting.
 */
export function HighlightParts(label, query)
{
    const text = String(label ?? '');
    const needle = normalized(query);
    if (!needle)
    {
        return [{ text, match: false }];
    }
    const index = text.toLowerCase().indexOf(needle);
    if (index === numbers.none)
    {
        return [{ text, match: false }];
    }
    const parts = [];
    if (index > numbers.zero)
    {
        parts.push({ text: text.slice(numbers.zero, index), match: false });
    }
    parts.push({ text: text.slice(index, index + needle.length), match: true });
    if (index + needle.length < text.length)
    {
        parts.push({ text: text.slice(index + needle.length), match: false });
    }
    return parts;
}

/**
 * Ranks matching Game Rules sections and current-section entries for the live dropdown.
 */
export function FilterSuggestions(sections, entries, rawQuery, { showAllSections = false } = {})
{
    const query = normalized(rawQuery);
    if (!query || showAllSections)
    {
        return {
            sections: sections.map((section) => ({
                kind: itemKinds.section,
                id: section.id,
                label: section.label || section.id,
                meta: section.id,
            })),
            entries: [],
        };
    }

    const matchedSections = sections
        .map((section, index) => ({
            section,
            index,
            score: scoreMatch(
                section.label || section.id,
                `${section.id} ${section.file || ''} ${section.folder || ''}`,
                query,
            ),
        }))
        .filter((row) => row.score !== scores.none)
        .sort((a, b) => (a.score - b.score) || (a.index - b.index))
        .map(({ section }) => ({
            kind: itemKinds.section,
            id: section.id,
            label: section.label || section.id,
            meta: section.id,
        }));

    const matchedEntries = (entries || [])
        .map((entry, index) => ({
            entry,
            index,
            score: scoreMatch(entry.label || entry.key, entry.key, query),
        }))
        .filter((row) => row.score !== scores.none)
        .sort((a, b) => (a.score - b.score) || (a.index - b.index))
        .slice(numbers.zero, config.maxEntries)
        .map(({ entry }) => ({
            kind: itemKinds.entry,
            key: entry.key,
            label: entry.label || entry.key,
            meta: entry.key !== entry.label ? entry.key : '',
        }));

    return {
        sections: matchedSections,
        entries: matchedEntries,
    };
}

function renderHighlighted(label, query)
{
    const span = El(DomTag.Span, { className: classes.itemLabel });
    for (const part of HighlightParts(label, query))
    {
        if (part.match)
        {
            span.append(El(DomTag.Mark, { className: classes.mark, text: part.text }));
        }
        else
        {
            span.append(document.createTextNode(part.text));
        }
    }
    return span;
}

export class SectionSearchBox
{
    constructor({
        sections,
        onSection,
        onFilter,
        getEntries = () => [],
        onSelectEntry = () => {},
    })
    {
        this.sections = sections;
        this.onSection = onSection;
        this.onFilter = onFilter;
        this.getEntries = getEntries;
        this.onSelectEntry = onSelectEntry;
        this.currentSectionId = sections[numbers.zero]?.id ?? '';
        this.isOpen = false;
        this.isFiltering = false;
        this.showAll = false;
        this.items = [];
        this.activeIndex = numbers.none;

        this.icon = El(DomTag.Span, {
            className: classes.icon,
            text: words.searchGlyph,
            attributes: { [attrs.ariaHidden]: attrs.true },
        });

        this.input = El(DomTag.Input, {
            className: classes.input,
            attributes: {
                [attrs.type]: attrs.textType,
                [attrs.role]: attrs.combobox,
                [attrs.autocomplete]: attrs.off,
                [attrs.spellcheck]: attrs.false,
                [attrs.ariaAutocomplete]: attrs.list,
                [attrs.ariaExpanded]: attrs.false,
                [attrs.ariaLabel]: words.placeholder,
            },
            on: {
                focus: () => this.OnFocus(),
                click: () => this.OnInputClick(),
                input: () => this.OnInput(),
                keydown: (event) => this.OnKeyDown(event),
                blur: () => this.OnBlur(),
            },
        });
        this.input.placeholder = words.placeholder;

        this.clearButton = El(DomTag.Button, {
            className: classes.clear,
            text: words.clearGlyph,
            title: words.clearTitle,
            attributes: {
                [attrs.type]: attrs.buttonType,
                [attrs.ariaLabel]: words.clearTitle,
            },
            on: {
                mousedown: (event) => event.preventDefault(),
                click: () => this.ClearSearch(),
            },
        });
        this.clearButton.hidden = true;

        this.caretButton = El(DomTag.Button, {
            className: classes.caret,
            text: words.caretGlyph,
            title: words.caretTitle,
            attributes: {
                [attrs.type]: attrs.buttonType,
                [attrs.ariaLabel]: words.caretTitle,
            },
            on: {
                mousedown: (event) => event.preventDefault(),
                click: () => this.ToggleAllSections(),
            },
        });

        this.menu = El(DomTag.Div, {
            className: classes.menu,
            attributes: { [attrs.role]: attrs.listbox },
        });
        this.menu.hidden = true;

        this.element = El(DomTag.Div, { className: classes.root }, [
            this.icon,
            this.input,
            this.clearButton,
            this.caretButton,
            this.menu,
        ]);

        this.ShowSection(this.currentSectionId);
    }

    CurrentSection()
    {
        return this.sections.find((section) => section.id === this.currentSectionId)
            ?? this.sections[numbers.zero]
            ?? null;
    }

    CurrentLabel()
    {
        const section = this.CurrentSection();
        return section?.label || section?.id || '';
    }

    SyncClearButton()
    {
        this.clearButton.hidden = !this.isFiltering || !this.input.value;
    }

    /** Updates the displayed active section and resets any stale dropdown state. */
    ShowSection(sectionId, filterText = '')
    {
        this.currentSectionId = sectionId;
        this.isFiltering = Boolean(filterText);
        this.showAll = false;
        this.input.value = filterText || this.CurrentLabel();
        this.SyncClearButton();
        this.Close();
    }

    OnFocus()
    {
        if (!this.isFiltering)
        {
            this.showAll = true;
            this.input.select();
        }
        this.Open();
    }

    OnInputClick()
    {
        if (!this.isOpen)
        {
            if (!this.isFiltering)
            {
                this.showAll = true;
                this.input.select();
            }
            this.Open();
        }
    }

    OnInput()
    {
        this.isFiltering = Boolean(this.input.value);
        this.showAll = false;
        this.SyncClearButton();
        this.onFilter?.(this.input.value);
        this.Open();
    }

    OnBlur()
    {
        this.Close();
        if (!this.isFiltering || !this.input.value.trim())
        {
            this.isFiltering = false;
            this.input.value = this.CurrentLabel();
            this.SyncClearButton();
        }
    }

    ClearSearch()
    {
        this.isFiltering = false;
        this.showAll = true;
        this.input.value = '';
        this.SyncClearButton();
        this.onFilter?.('');
        this.input.focus();
        this.Open();
    }

    ToggleAllSections()
    {
        if (this.isOpen && this.showAll)
        {
            this.Close();
            return;
        }
        this.showAll = true;
        this.input.focus();
        if (!this.isFiltering)
        {
            this.input.select();
        }
        this.Open();
    }

    Open()
    {
        this.isOpen = true;
        this.element.classList.add(classes.open);
        this.input.setAttribute(attrs.ariaExpanded, attrs.true);
        this.menu.hidden = false;
        this.RenderMenu();
    }

    Close()
    {
        this.isOpen = false;
        this.element.classList.remove(classes.open);
        this.input.setAttribute(attrs.ariaExpanded, attrs.false);
        this.menu.hidden = true;
        this.activeIndex = numbers.none;
    }

    RenderMenu()
    {
        const query = this.showAll ? '' : this.input.value;
        const { sections, entries } = FilterSuggestions(
            this.sections,
            this.getEntries(),
            query,
            { showAllSections: this.showAll },
        );
        const flat = [];
        const nodes = [];

        if (sections.length > numbers.zero)
        {
            const headText = query
                ? words.sectionsHead
                : words.allSectionsHead;
            nodes.push(El(DomTag.Div, { className: classes.groupHead, text: headText }));
            for (const item of sections)
            {
                const index = flat.length;
                flat.push(item);
                nodes.push(this.BuildItemNode(item, index, query));
            }
        }

        if (entries.length > numbers.zero)
        {
            const headText = words.entriesHead.replace('{section}', this.CurrentLabel());
            nodes.push(El(DomTag.Div, { className: classes.groupHead, text: headText }));
            for (const item of entries)
            {
                const index = flat.length;
                flat.push(item);
                nodes.push(this.BuildItemNode(item, index, query));
            }
        }

        if (flat.length === numbers.zero)
        {
            nodes.push(El(DomTag.Div, { className: classes.empty, text: words.empty }));
        }

        this.items = flat;
        this.menu.replaceChildren(...nodes);

        if (flat.length > numbers.zero)
        {
            const defaultIndex = query
                ? numbers.zero
                : Math.max(
                    numbers.zero,
                    flat.findIndex(
                        (item) => item.kind === itemKinds.section && item.id === this.currentSectionId,
                    ),
                );
            this.SetActiveIndex(defaultIndex, false);
        }
        else
        {
            this.activeIndex = numbers.none;
        }
    }

    BuildItemNode(item, index, query)
    {
        const isCurrent = item.kind === itemKinds.section && item.id === this.currentSectionId;
        const className = isCurrent
            ? `${classes.item} ${classes.itemCurrent}`
            : classes.item;
        const metaText = isCurrent
            ? words.currentBadge
            : (item.kind === itemKinds.entry ? item.meta : '');
        const children = [renderHighlighted(item.label, query)];
        if (metaText)
        {
            children.push(El(DomTag.Span, { className: classes.itemMeta, text: metaText }));
        }
        return El(DomTag.Button, {
            className,
            attributes: {
                [attrs.type]: attrs.buttonType,
                [attrs.role]: attrs.option,
                [attrs.ariaSelected]: isCurrent ? attrs.true : attrs.false,
            },
            on: {
                mousedown: (event) => event.preventDefault(),
                mouseenter: () => this.SetActiveIndex(index, false),
                click: () => this.Pick(item),
            },
        }, children);
    }

    ItemNodes()
    {
        return [...this.menu.querySelectorAll(`.${classes.item}`)];
    }

    SetActiveIndex(index, scroll = true)
    {
        const nodes = this.ItemNodes();
        if (nodes.length === numbers.zero)
        {
            this.activeIndex = numbers.none;
            return;
        }
        const bounded = ((index % nodes.length) + nodes.length) % nodes.length;
        this.activeIndex = bounded;
        nodes.forEach((node, idx) =>
        {
            node.classList.toggle(classes.itemActive, idx === bounded);
        });
        if (scroll)
        {
            nodes[bounded]?.scrollIntoView?.({ block: 'nearest' });
        }
    }

    Pick(item)
    {
        if (!item)
        {
            return;
        }
        if (item.kind === itemKinds.section)
        {
            this.isFiltering = false;
            this.showAll = false;
            this.Close();
            if (item.id === this.currentSectionId)
            {
                this.input.value = this.CurrentLabel();
                this.SyncClearButton();
                this.onFilter?.('');
                return;
            }
            this.onSection(item.id);
            return;
        }
        this.Close();
        this.onSelectEntry?.(item.key);
    }

    OnKeyDown(event)
    {
        if (event.key === keys.arrowDown)
        {
            event.preventDefault();
            if (!this.isOpen)
            {
                this.Open();
            }
            else
            {
                this.SetActiveIndex(this.activeIndex + numbers.one);
            }
            return;
        }
        if (event.key === keys.arrowUp)
        {
            event.preventDefault();
            if (!this.isOpen)
            {
                this.Open();
            }
            else
            {
                this.SetActiveIndex(this.activeIndex - numbers.one);
            }
            return;
        }
        if (event.key === keys.enter)
        {
            if (this.isOpen && this.activeIndex >= numbers.zero && this.items[this.activeIndex])
            {
                event.preventDefault();
                this.Pick(this.items[this.activeIndex]);
            }
            else if (!this.isOpen)
            {
                event.preventDefault();
                this.Open();
            }
            return;
        }
        if (event.key === keys.escape)
        {
            event.preventDefault();
            this.isFiltering = false;
            this.showAll = false;
            this.input.value = this.CurrentLabel();
            this.SyncClearButton();
            this.onFilter?.('');
            this.Close();
        }
    }
}
