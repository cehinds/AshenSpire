// Reusable searchable dropdown kit: supports single or multi-select, Outlook-style hover
// checkboxes, Select all, removable chips with overflow count, and a configurable hover tooltip.
import defaultConfig from './searchableDropdown.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from './dom.js';
import { CreateHoverTooltip } from './hoverTooltip.js';
import { FloatList } from './floatingList.js';

const { chipOverflowSeparator: CHIP_OVERFLOW_SEPARATOR } = defaultConfig.dom;
const NO_ACTIVE_INDEX = -1;
const OUTSIDE_PRESS_OPTIONS = { capture: true };
const NEXT_STEP = 1;
const PREVIOUS_STEP = -1;

function mergeConfig(overrides)
{
    return {
        ...defaultConfig,
        ...overrides,
        behavior: {
            ...defaultConfig.behavior,
            ...overrides?.behavior,
        },
        tooltip: {
            ...defaultConfig.tooltip,
            ...overrides?.tooltip,
        },
        classes: {
            ...defaultConfig.classes,
            ...overrides?.classes,
        },
    };
}

function makeNode(
    doc,
    tag,
    className,
    text = '',
)
{
    const node = doc.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (text)
    {
        node.textContent = text;
    }
    return node;
}

function tooltipContentFor(item)
{
    if (!item?.detailParts?.length)
    {
        return null;
    }
    return {
        title: item.detailTitle || item.label,
        parts: item.detailParts,
    };
}

function buildSelectAllRow(
    doc,
    config,
    texts,
    enabledMatches,
    selectedIds,
    onToggleAll,
)
{
    const { classes } = config;
    const row = makeNode(doc, DomTag.Label, classes.selectAll);
    const checkbox = doc.createElement(DomTag.Input);
    checkbox.type = InputType.checkbox;
    const checkedCount = enabledMatches.filter(item => selectedIds.has(item.id)).length;
    checkbox.checked = checkedCount === enabledMatches.length;
    checkbox.indeterminate = checkedCount > 0 && checkedCount < enabledMatches.length;
    checkbox.addEventListener(DomEvent.Change, () => onToggleAll(checkbox.checked));
    row.append(
        checkbox,
        makeNode(doc, DomTag.Span, '', texts.selectAll || ''),
    );
    return row;
}

function markDisabled(option, config)
{
    const { aria, behavior } = config;
    if (!behavior.allowDisabledHover)
    {
        option.disabled = true;
        return;
    }
    option.setAttribute(DomAttr.ariaDisabled, aria.flagOn);
}

function buildOptionName(
    doc,
    config,
    item,
    selected,
)
{
    const { behavior, classes } = config;
    const nameWrap = makeNode(doc, DomTag.Span, classes.optionName);
    if (behavior.multiSelect && !item.createdItem)
    {
        const checkbox = doc.createElement(DomTag.Input);
        checkbox.type = InputType.checkbox;
        checkbox.className = classes.check;
        checkbox.checked = selected;
        checkbox.tabIndex = NO_ACTIVE_INDEX;
        nameWrap.append(checkbox);
    }
    if (item.swatch)
    {
        const swatch = makeNode(doc, DomTag.Span, classes.swatch);
        swatch.style.backgroundColor = item.swatch;
        nameWrap.append(swatch);
    }
    nameWrap.append(makeNode(doc, DomTag.Span, '', item.label));
    if (item.badge)
    {
        nameWrap.append(makeNode(doc, DomTag.Span, classes.badge, item.badge));
    }
    return nameWrap;
}

function bindOption(
    option,
    item,
    handlers,
)
{
    option.addEventListener(DomEvent.PointerEnter, () => handlers.onHover(item, option));
    option.addEventListener(DomEvent.PointerLeave, handlers.onLeave);
    option.addEventListener(DomEvent.Focus, () => handlers.onHover(item, option));
    option.addEventListener(DomEvent.Click, () => handlers.onPick(item));
}

function buildOptionNode(
    doc,
    config,
    item,
    stateFlags,
    handlers,
)
{
    const { aria, classes } = config;
    const option = makeNode(doc, DomTag.Button, classes.option);
    option.type = InputType.button;
    option.setAttribute(DomAttr.role, aria.optionRole);
    if (item.disabled)
    {
        markDisabled(option, config);
    }
    option.classList.toggle(classes.selected, stateFlags.selected);
    option.classList.toggle(classes.active, stateFlags.active);
    option.append(buildOptionName(
        doc,
        config,
        item,
        stateFlags.selected,
    ));
    if (item.meta)
    {
        option.append(makeNode(doc, DomTag.Span, classes.optionMeta, item.meta));
    }
    bindOption(option, item, handlers);
    return option;
}

function buildChip(
    doc,
    config,
    texts,
    item,
    onRemove,
    chipContent,
)
{
    const {
        glyphs,
        classes,
    } = config;
    const content = chipContent?.(item);
    const chip = makeNode(doc, DomTag.Span, classes.chip);
    const remove = makeNode(doc, DomTag.Button, classes.chipRemove, glyphs.remove);
    remove.type = InputType.button;
    const removeLabel = texts.formatRemove
        ? texts.formatRemove(item.label)
        : item.label;
    remove.title = removeLabel;
    remove.setAttribute(DomAttr.ariaLabel, removeLabel);
    remove.addEventListener(DomEvent.Click, () => onRemove(item.id));
    chip.append(makeNode(doc, DomTag.Span, '', content?.label ?? item.label));
    if (content?.detail)
    {
        chip.append(makeNode(doc, DomTag.Span, classes.chipDetail, content.detail));
    }
    if (content?.title)
    {
        chip.title = content.title;
    }
    chip.append(remove);
    return chip;
}

function buildOverflowChip(
    doc,
    config,
    texts,
    hiddenItems,
)
{
    const overflowLabel = texts.formatOverflow
        ? texts.formatOverflow(hiddenItems.length)
        : String(hiddenItems.length);
    const overflow = makeNode(
        doc,
        DomTag.Span,
        config.classes.overflow,
        overflowLabel,
    );
    overflow.title = hiddenItems
        .map(entry => entry.label)
        .join(CHIP_OVERFLOW_SEPARATOR);
    return overflow;
}

function renderChipTray(
    doc,
    config,
    texts,
    chipsNode,
    pickedItems,
    onRemove,
    chipContent,
)
{
    const { behavior } = config;
    chipsNode.replaceChildren();
    chipsNode.hidden = !behavior.showChips || pickedItems.length === 0;
    if (chipsNode.hidden)
    {
        return;
    }
    const visible = pickedItems.slice(0, behavior.maxVisibleChips);
    for (const item of visible)
    {
        chipsNode.append(buildChip(
            doc,
            config,
            texts,
            item,
            onRemove,
            chipContent,
        ));
    }
    const hiddenItems = pickedItems.slice(behavior.maxVisibleChips);
    if (hiddenItems.length > 0)
    {
        chipsNode.append(buildOverflowChip(
            doc,
            config,
            texts,
            hiddenItems,
        ));
    }
}

function enabledIndicesOf(matches)
{
    return matches
        .map((item, index) => (
            item.disabled
                ? NO_ACTIVE_INDEX
                : index
        ))
        .filter(index => index >= 0);
}

// Steps through the enabled rows, wrapping at both ends; a first step lands on an end row.
function nextActiveIndex(
    enabledIndices,
    activeIndex,
    step,
)
{
    const count = enabledIndices.length;
    const currentPos = enabledIndices.indexOf(activeIndex);
    if (currentPos < 0)
    {
        return step > 0
            ? enabledIndices[0]
            : enabledIndices[count - 1];
    }
    return enabledIndices[(currentPos + step + count) % count];
}

class SearchableDropdown
{
    constructor({
        doc,
        items,
        texts,
        config,
        initialIds,
        onSelectionChange,
        chipContent,
        createItem,
    })
    {
        this.doc = doc;
        this.chipContent = chipContent;
        this.createItem = createItem;
        this.items = items;
        this.texts = texts;
        this.config = mergeConfig(config);
        this.onSelectionChange = onSelectionChange;
        this.selectedIds = new Set(initialIds);
        this.open = false;
        this.filtering = false;
        this.activeIndex = NO_ACTIVE_INDEX;
        this.buildNodes();
        this.showInitialChoice();
        this.optionHandlers = {
            onHover: (item, option) => this.tooltip.schedule(tooltipContentFor(item), option),
            onLeave: this.tooltip.hide,
            onPick: item => this.pickItem(item),
        };
        this.bindEvents();
    }

    // A picker shows its starting choice as a later pick does: chips, or the box text.
    showInitialChoice()
    {
        if (this.config.behavior.multiSelect)
        {
            this.renderChips();
            return;
        }
        const chosen = this.items.find(item => this.selectedIds.has(item.id));
        if (chosen)
        {
            this.searchInput.value = chosen.label;
        }
    }

    buildNodes()
    {
        const { doc, config } = this;
        const {
            input,
            aria,
            glyphs,
            classes,
        } = config;
        this.picker = makeNode(doc, DomTag.Div, classes.picker);
        this.combo = makeNode(doc, DomTag.Div, classes.combo);
        this.searchInput = makeNode(doc, DomTag.Input, classes.search);
        this.searchInput.type = InputType.search;
        this.searchInput.placeholder = this.texts.searchPlaceholder || '';
        this.searchInput.autocomplete = input.autocompleteOff;
        this.caret = makeNode(doc, DomTag.Button, classes.caret, glyphs.caret);
        this.caret.type = InputType.button;
        this.caret.setAttribute(DomAttr.ariaExpanded, aria.flagOff);
        this.list = makeNode(doc, DomTag.Div, classes.list);
        this.list.setAttribute(DomAttr.role, aria.listboxRole);
        this.list.hidden = true;
        this.chips = makeNode(doc, DomTag.Div, classes.chips);
        this.chips.hidden = true;
        this.tooltip = CreateHoverTooltip({
            doc,
            config: config.tooltip,
            boundaryElement: this.list,
        });
        this.combo.append(this.searchInput, this.caret);
        this.picker.append(
            this.combo,
            this.list,
            this.tooltip.node,
        );
    }

    // The create row leads the list when the typed text names an id the list lacks.
    createRow()
    {
        const text = this.searchInput.value.trim();
        const canCreate = this.config.behavior.allowCreate
            && this.createItem
            && this.filtering
            && text;
        const created = canCreate
            ? this.createItem(text)
            : null;
        if (!created)
        {
            return [];
        }
        const formatCreate = this.texts.formatCreate || (name => name);
        return [
            {
                id: created.id,
                label: formatCreate(created.label),
                createdItem: created,
            },
        ];
    }

    filteredItems()
    {
        return [...this.createRow(), ...this.matchingItems()];
    }

    matchingItems()
    {
        const query = this.filtering
            ? this.searchInput.value.trim().toLowerCase()
            : '';
        if (!query)
        {
            return this.items;
        }
        const primary = [];
        const secondary = [];
        for (const item of this.items)
        {
            if (
                item.label.toLowerCase().includes(query)
                || String(item.id || '').toLowerCase().includes(query)
            )
            {
                primary.push(item);
            }
            else if (item.searchText?.toLowerCase().includes(query))
            {
                secondary.push(item);
            }
        }
        return [...primary, ...secondary];
    }

    selectedItems()
    {
        return this.items.filter(item => this.selectedIds.has(item.id));
    }

    hasSelectAllHeader(enabledMatches)
    {
        const { behavior } = this.config;
        return behavior.multiSelect && behavior.showSelectAll && enabledMatches.length > 0;
    }

    headerOffset(enabledMatches)
    {
        return this.hasSelectAllHeader(enabledMatches)
            ? 1
            : 0;
    }

    renderChips()
    {
        renderChipTray(
            this.doc,
            this.config,
            this.texts,
            this.chips,
            this.selectedItems(),
            itemId => this.removeItem(itemId),
            this.chipContent,
        );
    }

    notify()
    {
        this.renderChips();
        if (this.open)
        {
            this.renderList();
        }
        this.onSelectionChange([...this.selectedIds]);
    }

    removeItem(itemId)
    {
        this.selectedIds.delete(itemId);
        this.notify();
    }

    toggleItem(itemId)
    {
        if (this.selectedIds.has(itemId))
        {
            this.selectedIds.delete(itemId);
            return;
        }
        this.selectedIds.add(itemId);
    }

    pickItem(item)
    {
        if (item.disabled)
        {
            return;
        }
        const { behavior } = this.config;
        if (item.createdItem)
        {
            this.addCreated(item.createdItem);
            return;
        }
        if (behavior.multiSelect)
        {
            this.toggleItem(item.id);
        }
        else
        {
            this.selectedIds.clear();
            this.selectedIds.add(item.id);
            this.filtering = false;
            this.searchInput.value = item.label;
        }
        if (behavior.closeOnSelect && !behavior.multiSelect)
        {
            this.setOpen(false);
        }
        this.notify();
    }

    addCreated(created)
    {
        if (!this.items.some(item => item.id === created.id))
        {
            this.items.push(created);
        }
        this.selectedIds.add(created.id);
        this.searchInput.value = '';
        this.filtering = false;
        this.activeIndex = NO_ACTIVE_INDEX;
        this.notify();
    }

    setOpen(next)
    {
        const { aria } = this.config;
        this.open = next;
        this.list.hidden = !next;
        this.caret.setAttribute(
            DomAttr.ariaExpanded,
            next
                ? aria.flagOn
                : aria.flagOff,
        );
        this.releaseFloat?.();
        this.releaseFloat = null;
        this.releaseOutside?.();
        this.releaseOutside = null;
        if (next)
        {
            this.renderList();
            this.releaseFloat = FloatList(
                this.list,
                this.combo,
                () => this.setOpen(false),
            );
            this.releaseOutside = this.watchOutsidePress();
            return;
        }
        this.tooltip.hide();
    }

    // An open list closes on any press outside its picker, whoever placed it on the page.
    watchOutsidePress()
    {
        const doc = this.picker.ownerDocument;
        const onPress = event => this.closeIfOutside(event.target);
        doc.addEventListener(DomEvent.PointerDown, onPress, OUTSIDE_PRESS_OPTIONS);
        return () => doc.removeEventListener(DomEvent.PointerDown, onPress, OUTSIDE_PRESS_OPTIONS);
    }

    toggleAll(enabledMatches, checked)
    {
        for (const entry of enabledMatches)
        {
            if (checked)
            {
                this.selectedIds.add(entry.id);
            }
            else
            {
                this.selectedIds.delete(entry.id);
            }
        }
        this.notify();
    }

    buildSelectAll(enabledMatches)
    {
        return buildSelectAllRow(
            this.doc,
            this.config,
            this.texts,
            enabledMatches,
            this.selectedIds,
            checked => this.toggleAll(enabledMatches, checked),
        );
    }

    renderEmpty()
    {
        const { classes } = this.config;
        this.list.append(makeNode(
            this.doc,
            DomTag.Div,
            classes.empty,
            this.texts.emptyText || '',
        ));
        this.activeIndex = NO_ACTIVE_INDEX;
        this.tooltip.hide();
    }

    appendOptions(matches)
    {
        matches.forEach((item, index) =>
        {
            this.list.append(buildOptionNode(
                this.doc,
                this.config,
                item,
                {
                    selected: this.selectedIds.has(item.id),
                    active: index === this.activeIndex,
                },
                this.optionHandlers,
            ));
        });
    }

    syncTooltip(matches, enabledMatches)
    {
        if (this.activeIndex < 0 || !matches[this.activeIndex])
        {
            this.tooltip.hide();
            return;
        }
        const activeNode = this.list.children[
            this.activeIndex + this.headerOffset(enabledMatches)
        ];
        this.tooltip.show(tooltipContentFor(matches[this.activeIndex]), activeNode);
    }

    renderList()
    {
        const matches = this.filteredItems();
        const enabledMatches = matches.filter(item => !item.disabled && !item.createdItem);
        this.list.classList.toggle(this.config.classes.hasSelection, this.selectedIds.size > 0);
        this.list.replaceChildren();
        if (!matches.length)
        {
            this.renderEmpty();
            return;
        }
        if (this.hasSelectAllHeader(enabledMatches))
        {
            this.list.append(this.buildSelectAll(enabledMatches));
        }
        if (this.activeIndex >= matches.length)
        {
            this.activeIndex = NO_ACTIVE_INDEX;
        }
        this.appendOptions(matches);
        this.syncTooltip(matches, enabledMatches);
    }

    moveActive(step)
    {
        const matches = this.filteredItems();
        const enabledIndices = enabledIndicesOf(matches);
        if (!enabledIndices.length)
        {
            return;
        }
        const enabledMatches = matches.filter(item => !item.disabled && !item.createdItem);
        this.activeIndex = nextActiveIndex(enabledIndices, this.activeIndex, step);
        this.renderList();
        const targetNode = this.list.children[
            this.activeIndex + this.headerOffset(enabledMatches)
        ];
        targetNode?.scrollIntoView({ block: this.config.aria.scrollNearest });
    }

    stepWithArrow(event, step)
    {
        event.preventDefault();
        if (!this.open)
        {
            this.setOpen(true);
        }
        this.moveActive(step);
    }

    pickCandidate(event)
    {
        const matches = this.filteredItems();
        const candidate = this.activeIndex >= 0
            ? matches[this.activeIndex]
            : matches.find(item => !item.disabled && !item.createdItem)
                ?? matches.find(item => !item.disabled);
        if (candidate && !candidate.disabled)
        {
            event.preventDefault();
            this.pickItem(candidate);
        }
    }

    handleKeydown(event)
    {
        if (event.key === KeyName.ArrowDown)
        {
            this.stepWithArrow(event, NEXT_STEP);
            return;
        }
        if (event.key === KeyName.ArrowUp)
        {
            this.stepWithArrow(event, PREVIOUS_STEP);
            return;
        }
        if (event.key === KeyName.Enter && this.open)
        {
            this.pickCandidate(event);
            return;
        }
        if (event.key === KeyName.Escape && this.open)
        {
            event.preventDefault();
            event.stopPropagation();
            this.setOpen(false);
        }
    }

    handleFocus()
    {
        this.filtering = false;
        this.setOpen(true);
        if (!this.config.behavior.multiSelect)
        {
            this.searchInput.select();
        }
    }

    handleSearchClick()
    {
        if (this.open)
        {
            return;
        }
        this.filtering = false;
        this.setOpen(true);
    }

    handleInput()
    {
        this.filtering = true;
        this.activeIndex = NO_ACTIVE_INDEX;
        this.setOpen(true);
    }

    handleCaretClick()
    {
        if (this.open)
        {
            this.setOpen(false);
            return;
        }
        this.filtering = false;
        this.setOpen(true);
        this.searchInput.focus();
    }

    bindEvents()
    {
        const { searchInput, caret } = this;
        searchInput.addEventListener(DomEvent.Focus, () => this.handleFocus());
        searchInput.addEventListener(DomEvent.Click, () => this.handleSearchClick());
        searchInput.addEventListener(DomEvent.Input, () => this.handleInput());
        searchInput.addEventListener(DomEvent.KeyDown, event => this.handleKeydown(event));
        caret.addEventListener(DomEvent.Click, () => this.handleCaretClick());
    }

    closeIfOutside(target)
    {
        if (this.open && !this.picker.contains(target))
        {
            this.setOpen(false);
        }
    }
}

/**
 * Creates a configurable searchable dropdown (single or multi-select) with chips and tooltip.
 * `chipContent(item)` may return `{ label, detail, title }` to restyle a chip; `refreshChips()`
 * redraws the chips after the data behind them changed. With behavior.allowCreate, the
 * `createItem(text)` callback returns a new `{ id, label }` item (or null) to offer as the first row.
 */
export function CreateSearchableDropdown({
    doc,
    items,
    texts = {},
    config = {},
    initialIds = [],
    onSelectionChange = () => undefined,
    chipContent = null,
    createItem = null,
})
{
    const dropdown = new SearchableDropdown({
        doc,
        items,
        texts,
        config,
        initialIds,
        onSelectionChange,
        chipContent,
        createItem,
    });
    return {
        node: dropdown.picker,
        chips: dropdown.chips,
        input: dropdown.searchInput,
        getValues: () => [...dropdown.selectedIds],
        refreshChips: () => dropdown.renderChips(),
        closeIfOutside: target => dropdown.closeIfOutside(target),
    };
}
