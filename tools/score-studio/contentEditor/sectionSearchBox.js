// Unified Google/YouTube-style searchable dropdown combobox for Game Rules:
// replaces the separate section <select> and entry Search <input> with one live autocomplete field.
import config from './sectionSearchBox.json' with { type: 'json' };
import searchConfig from './rulesSearchIndex.json' with { type: 'json' };
import {
    Normalized as normalized,
    ScoreMatch as scoreMatch,
    TextPreview,
} from './searchScoring.js';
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
    scrollOptions,
} = config;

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

function entryMeta(entry, query)
{
    const preview = TextPreview(entry.text, query);
    if (preview)
    {
        return preview;
    }
    return entry.key !== entry.label ? entry.key : '';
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
            score: scoreMatch(entry.label || entry.key, entry.key, query, entry.text),
        }))
        .filter((row) => row.score !== scores.none)
        .sort((a, b) => (a.score - b.score) || (a.index - b.index))
        .slice(numbers.zero, config.maxEntries)
        .map(({ entry }) => ({
            kind: itemKinds.entry,
            key: entry.key,
            label: entry.label || entry.key,
            meta: entryMeta(entry, query),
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
        searchEverywhere = null,
        onSelectGlobal = () => {},
    })
    {
        this.sections = sections;
        this.hiddenIds = new Set();
        this.onSection = onSection;
        this.onFilter = onFilter;
        this.getEntries = getEntries;
        this.onSelectEntry = onSelectEntry;
        this.searchEverywhere = searchEverywhere;
        this.onSelectGlobal = onSelectGlobal;
        this.global = null;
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

    /** Leaves these section ids out of the menu (a switched-off feature owns them). */
    SetHidden(sectionIds)
    {
        this.hiddenIds = new Set(sectionIds);
    }

    VisibleSections()
    {
        return this.sections.filter((section) =>
        {
            return !this.hiddenIds.has(section.id);
        });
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
            this.VisibleSections(),
            this.getEntries(),
            query,
            { showAllSections: this.showAll },
        );
        const globalRows = this.GlobalRows(query);
        const flat = [];
        const nodes = [];
        const headText = query
            ? words.sectionsHead
            : words.allSectionsHead;
        this.AddGroup(nodes, flat, headText, sections, query);
        const entriesHead = words.entriesHead.replace(words.sectionToken, this.CurrentLabel());
        this.AddGroup(nodes, flat, entriesHead, entries, query);
        this.AddGlobalGroup(nodes, flat, globalRows, query);
        if (flat.length === numbers.zero && globalRows !== null)
        {
            const emptyText = words.empty.replace(words.queryToken, query.trim());
            nodes.push(El(DomTag.Div, { className: classes.empty, text: emptyText }));
        }
        this.items = flat;
        this.menu.replaceChildren(...nodes);
        this.ActivateDefault(query, flat);
    }

    AddGroup(nodes, flat, headText, items, query)
    {
        if (items.length === numbers.zero)
        {
            return;
        }
        nodes.push(El(DomTag.Div, { className: classes.groupHead, text: headText }));
        for (const item of items)
        {
            const index = flat.length;
            flat.push(item);
            nodes.push(this.BuildItemNode(item, index, query));
        }
    }

    AddGlobalGroup(nodes, flat, globalRows, query)
    {
        if (globalRows === null)
        {
            nodes.push(El(DomTag.Div, {
                className: classes.empty,
                text: words.searching,
            }));
            return;
        }
        this.AddGroup(nodes, flat, words.everywhereHead, globalRows, query);
    }

    ActivateDefault(query, flat)
    {
        if (flat.length === numbers.zero)
        {
            this.activeIndex = numbers.none;
            return;
        }
        const currentIndex = flat.findIndex(
            (item) => item.kind === itemKinds.section && item.id === this.currentSectionId,
        );
        const defaultIndex = query
            ? numbers.zero
            : Math.max(numbers.zero, currentIndex);
        this.SetActiveIndex(defaultIndex, false);
    }

    /** Rows from every other section for `query`; null while the search is still running. */
    GlobalRows(query)
    {
        const needle = normalized(query);
        const isActive = this.searchEverywhere
            && !this.showAll
            && needle.length >= searchConfig.minQueryLength;
        if (!isActive)
        {
            return [];
        }
        if (!this.HasGlobalFor(needle))
        {
            this.StartGlobalSearch(needle);
        }
        return this.global.rows;
    }

    // Cached rows hold for one query and the section they left out, which changes on a switch.
    HasGlobalFor(needle)
    {
        return this.global?.query === needle
            && this.global.sectionId === this.currentSectionId;
    }

    StartGlobalSearch(needle)
    {
        const pending = {
            query: needle,
            sectionId: this.currentSectionId,
            rows: null,
        };
        this.global = pending;
        this.searchEverywhere(needle, this.currentSectionId)
            .catch(() => [])
            .then((rows) =>
            {
                if (this.global !== pending)
                {
                    return;
                }
                pending.rows = rows.map((row) => ({ kind: itemKinds.global, ...row }));
                this.RefreshAfterGlobal(needle);
            });
    }

    RefreshAfterGlobal(needle)
    {
        const stillTyping = normalized(this.input.value) === needle;
        if (!this.isOpen || this.showAll || !stillTyping)
        {
            return;
        }
        const previous = this.activeIndex;
        this.RenderMenu();
        if (previous > numbers.zero)
        {
            this.SetActiveIndex(previous, false);
        }
    }

    /** Forgets cached all-rules results, such as after an edit, so the next render re-searches. */
    ResetGlobal()
    {
        this.global = null;
    }

    BuildItemNode(item, index, query)
    {
        const isCurrent = item.kind === itemKinds.section && item.id === this.currentSectionId;
        const className = isCurrent
            ? `${classes.item} ${classes.itemCurrent}`
            : classes.item;
        const hasMeta = item.kind === itemKinds.entry || item.kind === itemKinds.global;
        const metaText = isCurrent
            ? words.currentBadge
            : (hasMeta ? item.meta : '');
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
            nodes[bounded]?.scrollIntoView?.(scrollOptions);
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
                this.ClearFilter();
                return;
            }
            this.onSection(item.id);
            return;
        }
        this.Close();
        if (item.kind === itemKinds.global)
        {
            this.isFiltering = false;
            this.onSelectGlobal?.(item.sectionId, item.key);
            return;
        }
        // The list filter does not search entry text, so a text match would stay hidden.
        this.ClearFilter();
        this.onSelectEntry?.(item.key);
    }

    ClearFilter()
    {
        this.isFiltering = false;
        this.input.value = this.CurrentLabel();
        this.SyncClearButton();
        this.onFilter?.('');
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
