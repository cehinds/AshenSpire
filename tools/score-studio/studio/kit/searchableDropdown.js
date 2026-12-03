// Reusable searchable dropdown kit: supports single or multi-select, Outlook-style hover
// checkboxes, Select all, removable chips with overflow count, and a configurable hover tooltip.
import defaultConfig from './searchableDropdown.json' with { type: 'json' };
import { CreateHoverTooltip } from './hoverTooltip.js';

const DomEvent = Object.freeze({
    change: 'change',
    click: 'click',
    focus: 'focus',
    input: 'input',
    keydown: 'keydown',
    pointerenter: 'pointerenter',
    pointerleave: 'pointerleave',
});
const Key = Object.freeze({
    down: 'ArrowDown',
    up: 'ArrowUp',
    enter: 'Enter',
    escape: 'Escape',
});
const NO_ACTIVE_INDEX = -1;
const NEWLINE_JOIN = '\n';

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
    const { tags, input, classes } = config;
    const row = makeNode(doc, tags.label, classes.selectAll);
    const checkbox = doc.createElement(tags.input);
    checkbox.type = input.checkboxType;
    const checkedCount = enabledMatches.filter(item => selectedIds.has(item.id)).length;
    checkbox.checked = checkedCount === enabledMatches.length;
    checkbox.indeterminate = checkedCount > 0 && checkedCount < enabledMatches.length;
    checkbox.addEventListener(DomEvent.change, () => onToggleAll(checkbox.checked));
    row.append(
        checkbox,
        makeNode(doc, tags.span, '', texts.selectAll || ''),
    );
    return row;
}

function buildOptionNode(
    doc,
    config,
    item,
    stateFlags,
    handlers,
)
{
    const {
        tags,
        input,
        aria,
        behavior,
        classes,
    } = config;
    const option = makeNode(doc, tags.button, classes.option);
    option.type = input.buttonType;
    option.setAttribute(aria.role, aria.optionRole);
    if (item.disabled)
    {
        if (behavior.allowDisabledHover)
        {
            option.setAttribute(aria.disabled, aria.flagOn);
        }
        else
        {
            option.disabled = true;
        }
    }
    option.classList.toggle(classes.selected, stateFlags.selected);
    option.classList.toggle(classes.active, stateFlags.active);

    const nameWrap = makeNode(doc, tags.span, classes.optionName);
    if (behavior.multiSelect)
    {
        const checkbox = doc.createElement(tags.input);
        checkbox.type = input.checkboxType;
        checkbox.className = classes.check;
        checkbox.checked = stateFlags.selected;
        checkbox.tabIndex = NO_ACTIVE_INDEX;
        nameWrap.append(checkbox);
    }
    nameWrap.append(makeNode(doc, tags.span, '', item.label));
    if (item.badge)
    {
        nameWrap.append(makeNode(doc, tags.span, classes.badge, item.badge));
    }
    option.append(nameWrap);
    if (item.meta)
    {
        option.append(makeNode(doc, tags.span, classes.optionMeta, item.meta));
    }

    option.addEventListener(DomEvent.pointerenter, () => handlers.onHover(item, option));
    option.addEventListener(DomEvent.pointerleave, handlers.onLeave);
    option.addEventListener(DomEvent.focus, () => handlers.onHover(item, option));
    option.addEventListener(DomEvent.click, () => handlers.onPick(item));
    return option;
}

function renderChipTray(
    doc,
    config,
    texts,
    chipsNode,
    pickedItems,
    onRemove,
)
{
    const {
        tags,
        input,
        aria,
        glyphs,
        behavior,
        classes,
    } = config;
    chipsNode.replaceChildren();
    chipsNode.hidden = !behavior.showChips || pickedItems.length === 0;
    if (chipsNode.hidden)
    {
        return;
    }
    const visible = pickedItems.slice(0, behavior.maxVisibleChips);
    for (const item of visible)
    {
        const chip = makeNode(doc, tags.span, classes.chip);
        const remove = makeNode(doc, tags.button, classes.chipRemove, glyphs.remove);
        remove.type = input.buttonType;
        const removeLabel = texts.formatRemove
            ? texts.formatRemove(item.label)
            : item.label;
        remove.title = removeLabel;
        remove.setAttribute(aria.label, removeLabel);
        remove.addEventListener(DomEvent.click, () => onRemove(item.id));
        chip.append(
            makeNode(doc, tags.span, '', item.label),
            remove,
        );
        chipsNode.append(chip);
    }
    const extraCount = pickedItems.length - visible.length;
    if (extraCount > 0)
    {
        const overflowLabel = texts.formatOverflow
            ? texts.formatOverflow(extraCount)
            : String(extraCount);
        const overflow = makeNode(doc, tags.span, classes.overflow, overflowLabel);
        overflow.title = pickedItems
            .slice(behavior.maxVisibleChips)
            .map(entry => entry.label)
            .join(NEWLINE_JOIN);
        chipsNode.append(overflow);
    }
}

/** Creates a configurable searchable dropdown (single or multi-select) with optional chips & tooltip. */
export function CreateSearchableDropdown({
    doc,
    items,
    texts = {},
    config: overrides = {},
    initialIds = [],
    onSelectionChange = () => undefined,
})
{
    const config = mergeConfig(overrides);
    const {
        tags,
        input: inputConfig,
        aria,
        glyphs,
        behavior,
        classes,
    } = config;
    const selectedIds = new Set(initialIds);
    let open = false;
    let filtering = false;
    let activeIndex = NO_ACTIVE_INDEX;

    const picker = makeNode(doc, tags.block, classes.picker);
    const combo = makeNode(doc, tags.block, classes.combo);
    const searchInput = makeNode(doc, tags.input, classes.search);
    searchInput.type = inputConfig.searchType;
    searchInput.placeholder = texts.searchPlaceholder || '';
    searchInput.autocomplete = inputConfig.autocompleteOff;

    const caret = makeNode(doc, tags.button, classes.caret, glyphs.caret);
    caret.type = inputConfig.buttonType;
    caret.setAttribute(aria.expanded, aria.flagOff);

    const list = makeNode(doc, tags.block, classes.list);
    list.setAttribute(aria.role, aria.listboxRole);
    list.hidden = true;

    const chips = makeNode(doc, tags.block, classes.chips);
    chips.hidden = true;

    const tooltip = CreateHoverTooltip({
        doc,
        config: config.tooltip,
        boundaryElement: list,
    });

    function filteredItems()
    {
        const query = filtering
            ? searchInput.value.trim().toLowerCase()
            : '';
        if (!query)
        {
            return items;
        }
        return items.filter(item => item.label.toLowerCase().includes(query));
    }

    function selectedItems()
    {
        return items.filter(item => selectedIds.has(item.id));
    }

    function hasSelectAllHeader(enabledMatches)
    {
        return behavior.multiSelect && behavior.showSelectAll && enabledMatches.length > 0;
    }

    function headerOffset(enabledMatches)
    {
        return hasSelectAllHeader(enabledMatches)
            ? 1
            : 0;
    }

    function notify()
    {
        renderChipTray(
            doc,
            config,
            texts,
            chips,
            selectedItems(),
            removeItem,
        );
        if (open)
        {
            renderList();
        }
        onSelectionChange([...selectedIds]);
    }

    function removeItem(itemId)
    {
        selectedIds.delete(itemId);
        notify();
    }

    function pickItem(item)
    {
        if (item.disabled)
        {
            return;
        }
        if (behavior.multiSelect)
        {
            if (selectedIds.has(item.id))
            {
                selectedIds.delete(item.id);
            }
            else
            {
                selectedIds.add(item.id);
            }
        }
        else
        {
            selectedIds.clear();
            selectedIds.add(item.id);
            filtering = false;
            searchInput.value = item.label;
        }
        if (behavior.closeOnSelect && !behavior.multiSelect)
        {
            setOpen(false);
        }
        notify();
    }

    function setOpen(next)
    {
        open = next;
        list.hidden = !next;
        caret.setAttribute(
            aria.expanded,
            next
                ? aria.flagOn
                : aria.flagOff,
        );
        if (next)
        {
            renderList();
        }
        else
        {
            tooltip.hide();
        }
    }

    function renderList()
    {
        const matches = filteredItems();
        const enabledMatches = matches.filter(item => !item.disabled);
        list.classList.toggle(classes.hasSelection, selectedIds.size > 0);
        list.replaceChildren();
        if (!matches.length)
        {
            list.append(makeNode(doc, tags.block, classes.empty, texts.emptyText || ''));
            activeIndex = NO_ACTIVE_INDEX;
            tooltip.hide();
            return;
        }
        if (hasSelectAllHeader(enabledMatches))
        {
            const selectAllRow = buildSelectAllRow(
                doc,
                config,
                texts,
                enabledMatches,
                selectedIds,
                checked =>
                {
                    for (const entry of enabledMatches)
                    {
                        if (checked)
                        {
                            selectedIds.add(entry.id);
                        }
                        else
                        {
                            selectedIds.delete(entry.id);
                        }
                    }
                    notify();
                },
            );
            list.append(selectAllRow);
        }
        if (activeIndex >= matches.length)
        {
            activeIndex = NO_ACTIVE_INDEX;
        }
        const handlers = {
            onHover: (item, option) => tooltip.schedule(tooltipContentFor(item), option),
            onLeave: tooltip.hide,
            onPick: pickItem,
        };
        matches.forEach((item, index) =>
        {
            const option = buildOptionNode(
                doc,
                config,
                item,
                {
                    selected: selectedIds.has(item.id),
                    active: index === activeIndex,
                },
                handlers,
            );
            list.append(option);
        });
        if (activeIndex >= 0 && matches[activeIndex])
        {
            const activeNode = list.children[activeIndex + headerOffset(enabledMatches)];
            tooltip.show(tooltipContentFor(matches[activeIndex]), activeNode);
        }
        else
        {
            tooltip.hide();
        }
    }

    function moveActive(step)
    {
        const matches = filteredItems();
        const enabledMatches = matches.filter(item => !item.disabled);
        const enabledIndices = matches
            .map((item, index) => (item.disabled ? NO_ACTIVE_INDEX : index))
            .filter(index => index >= 0);
        if (!enabledIndices.length)
        {
            return;
        }
        const currentPos = enabledIndices.indexOf(activeIndex);
        const wrappedPos = (currentPos + step + enabledIndices.length) % enabledIndices.length;
        const fallbackPos = step > 0
            ? 0
            : enabledIndices.length - 1;
        const nextPos = currentPos < 0
            ? fallbackPos
            : wrappedPos;
        activeIndex = enabledIndices[nextPos];
        renderList();
        const targetNode = list.children[activeIndex + headerOffset(enabledMatches)];
        targetNode?.scrollIntoView({ block: aria.scrollNearest });
    }

    function handleKeydown(event)
    {
        if (event.key === Key.down)
        {
            event.preventDefault();
            if (!open)
            {
                setOpen(true);
            }
            moveActive(1);
            return;
        }
        if (event.key === Key.up)
        {
            event.preventDefault();
            if (!open)
            {
                setOpen(true);
            }
            moveActive(-1);
            return;
        }
        if (event.key === Key.enter && open)
        {
            const matches = filteredItems();
            const candidate = activeIndex >= 0
                ? matches[activeIndex]
                : matches.find(item => !item.disabled);
            if (candidate && !candidate.disabled)
            {
                event.preventDefault();
                pickItem(candidate);
            }
            return;
        }
        if (event.key === Key.escape && open)
        {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
        }
    }

    searchInput.addEventListener(DomEvent.focus, () =>
    {
        filtering = false;
        setOpen(true);
        if (!behavior.multiSelect)
        {
            searchInput.select();
        }
    });
    searchInput.addEventListener(DomEvent.click, () =>
    {
        if (!open)
        {
            filtering = false;
            setOpen(true);
        }
    });
    searchInput.addEventListener(DomEvent.input, () =>
    {
        filtering = true;
        activeIndex = NO_ACTIVE_INDEX;
        setOpen(true);
    });
    searchInput.addEventListener(DomEvent.keydown, handleKeydown);
    caret.addEventListener(DomEvent.click, () =>
    {
        if (open)
        {
            setOpen(false);
        }
        else
        {
            filtering = false;
            setOpen(true);
            searchInput.focus();
        }
    });

    combo.append(searchInput, caret);
    picker.append(
        combo,
        list,
        tooltip.node,
    );
    return {
        node: picker,
        chips,
        input: searchInput,
        getValues: () => [...selectedIds],
        closeIfOutside: target =>
        {
            if (open && !picker.contains(target))
            {
                setOpen(false);
            }
        },
    };
}
