// The shared filter popover: types with All and order, classes with All, sort and direction.
// The words for the types, classes and sorts come from the caller's vocabulary.
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { ResolveComponent } from './components.js';
import { El } from './el.js';
import { FoldMenuHeads } from './fold.js';
import { AnchorMenu, CheckRow, CloseMenu, OpenMenuAnchor, PlaceMenu } from './menu.js';
import { MakeReorderable, ReorderSubset } from './reorder.js';

const { filter: filterConfig, tags } = kit;
const { classes, textKeys, glyphs } = filterConfig;
const ALL_SELECTED = true;
const NONE_SELECTED = false;
const SOME_SELECTED = null;
const NO_CHANGES = 0;

/** True when every value is in the set, false when none is, null when some are. */
export function AllState(set, values)
{
    const count = values.filter(value => set.has(value)).length;
    if (count === values.length)
    {
        return ALL_SELECTED;
    }
    return count === NO_CHANGES
        ? NONE_SELECTED
        : SOME_SELECTED;
}

function sameMembers(first, second)
{
    return [...first].sort().join() === [...second].sort().join();
}

/** How many of the filter's three groups differ from their defaults (the badge number). */
export function FilterChanges(filter, vocabulary)
{
    let changes = NO_CHANGES;
    if (!sameMembers(filter.shown, filter.defaultShown))
    {
        changes++;
    }
    if (filter.classes.size !== vocabulary.classes.length)
    {
        changes++;
    }
    if (filter.sort !== filterConfig.defaultSort || filter.descending)
    {
        changes++;
    }
    return changes;
}

function text(key, tokens)
{
    return StudioText(textKeys[key], tokens);
}

function buildTypesHead()
{
    const head = El(tags.div, kit.menu.classes.head);
    head.append(El(tags.span, '', text('show')), El(tags.span, '', text('order')));
    return head;
}

function setMembership(set, value, on)
{
    if (on)
    {
        set.add(value);
        return;
    }
    set.delete(value);
}

function buildMoveButton(glyph, tipKey, disabled)
{
    const button = El(tags.button, '', glyph);
    button.title = text(tipKey);
    button.disabled = disabled;
    return button;
}

function buildOrderButtons(context, index)
{
    const { filter } = context;
    const order = El(tags.span, classes.order);
    const up = buildMoveButton(glyphs.up, 'moveUp', index === 0);
    const down = buildMoveButton(glyphs.down, 'moveDown', index === filter.order.length - 1);
    const move = by => event =>
    {
        event.preventDefault();
        const [item] = filter.order.splice(index, 1);
        filter.order.splice(index + by, 0, item);
        context.change();
    };
    up.addEventListener(DomEvent.Click, move(-filterConfig.step));
    down.addEventListener(DomEvent.Click, move(filterConfig.step));
    order.append(up, down);
    return order;
}

function buildKindRow(context, kind, index)
{
    const { filter, counts, vocabulary } = context;
    const label = `${vocabulary.kindLabels[kind]}${filterConfig.countSeparator}${counts[kind]}`;
    const tip = vocabulary.kindTips[kind] + text('dragTipSuffix');
    const row = CheckRow(label, filter.shown.has(kind), on =>
    {
        setMembership(filter.shown, kind, on);
        context.change();
    }, buildOrderButtons(context, index), tip);
    const grip = El(tags.span, classes.grip, glyphs.grip);
    grip.title = text('dragToReorder');
    grip.addEventListener(DomEvent.Click, event => event.preventDefault());
    row.prepend(grip);
    row.dataset[filterConfig.keyDataKey] = kind;
    return row;
}

function buildKindRows(context)
{
    const { filter } = context;
    const rows = [
        buildTypesHead(),
        CheckRow(text('all'), AllState(filter.shown, filter.order), on =>
        {
            filter.order.forEach(kind => setMembership(filter.shown, kind, on));
            context.change();
        }, null, text('allTip')),
    ];
    filter.order.forEach((kind, index) => rows.push(buildKindRow(context, kind, index)));
    if (context.options.deployedToggle)
    {
        rows.push(CheckRow(text('onlyDeployed'), filter.onlyDeployed, on =>
        {
            filter.onlyDeployed = on;
            context.refresh();
        }, null, text('onlyDeployedTip')));
    }
    return rows;
}

function buildClassRow(context, className)
{
    const { filter, vocabulary } = context;
    const tip = vocabulary.classTips?.[className]
        || text('classTip', { class: className });
    return CheckRow(className, filter.classes.has(className), on =>
    {
        setMembership(filter.classes, className, on);
        context.change();
    }, null, tip);
}

function buildClassRows(context)
{
    const { filter, vocabulary } = context;
    const rows = [
        El(tags.hr),
        El(tags.div, kit.menu.classes.head, text('class')),
        CheckRow(text('allClasses'), AllState(filter.classes, vocabulary.classes), on =>
        {
            vocabulary.classes.forEach(name => setMembership(filter.classes, name, on));
            context.change();
        }, null, text('allClassesTip')),
    ];
    vocabulary.classes.forEach(name => rows.push(buildClassRow(context, name)));
    return rows;
}

function buildSortSelect(context)
{
    const { filter, vocabulary } = context;
    const select = El(tags.select, classes.control);
    select.setAttribute(filterConfig.ariaLabelAttribute, text('sortBy'));
    for (const [value, label] of vocabulary.sorts)
    {
        const option = El(tags.option, '', label);
        option.value = value;
        option.title = vocabulary.sortTips[value];
        option.selected = filter.sort === value;
        select.append(option);
    }
    select.addEventListener(DomEvent.Change, () =>
    {
        filter.sort = select.value;
        context.refresh();
    });
    return select;
}

function buildDirectionButton(context)
{
    const { filter } = context;
    const glyph = filter.descending
        ? glyphs.descending
        : glyphs.ascending;
    const tipKey = filter.descending
        ? 'descending'
        : 'ascending';
    const button = El(tags.button, classes.directionButton, glyph);
    button.title = text(tipKey);
    button.addEventListener(DomEvent.Click, event =>
    {
        event.preventDefault();
        filter.descending = !filter.descending;
        context.change();
    });
    return button;
}

function buildSortRows(context)
{
    const line = El(tags.div, classes.sortLine);
    line.append(buildSortSelect(context), buildDirectionButton(context));
    const rows = [
        El(tags.hr),
        El(tags.div, kit.menu.classes.head, text('sort')),
        line,
    ];
    if (context.options.deployedToggle)
    {
        rows.push(CheckRow(text('groupByType'), context.filter.group, on =>
        {
            context.filter.group = on;
            context.refresh();
        }, null, text('groupByTypeTip')));
    }
    return rows;
}

function buildClearRow(context)
{
    const { filter, vocabulary } = context;
    const clear = El(tags.div, classes.clear, text('clear'));
    clear.title = text('clearTip');
    clear.addEventListener(DomEvent.Click, () =>
    {
        filter.shown = new Set(filter.defaultShown);
        filter.classes = new Set(vocabulary.classes);
        filter.sort = filterConfig.defaultSort;
        filter.descending = false;
        context.change();
    });
    return [El(tags.hr), clear];
}

function rebuildMenu(context)
{
    const { menuNode } = context;
    menuNode.replaceChildren(
        ...buildKindRows(context),
        ...buildClassRows(context),
        ...buildSortRows(context),
        ...buildClearRow(context),
    );
    const scope = context.options.deployedToggle
        ? filterConfig.scopes.pane
        : filterConfig.scopes.gallery;
    FoldMenuHeads(menuNode, scope);
}

/**
 * The popover menu for a filter { shown, defaultShown, order, classes, sort, descending, ... }.
 * options: deployedToggle, and vocabulary { kindLabels, kindTips, classes, classTips, sorts, sortTips }.
 */
export function FilterPopover(filter, counts, refresh, options)
{
    const context = {
        menuNode: El(tags.div, kit.menu.classes.menu),
        filter,
        counts,
        refresh,
        options,
        vocabulary: options.vocabulary,
    };
    context.rebuild = () => rebuildMenu(context);
    context.change = () =>
    {
        refresh();
        context.rebuild();
    };
    context.rebuild();
    MakeReorderable(context.menuNode, {
        itemSelector: filterConfig.rowSelector,
        handle: filterConfig.handleSelector,
        axis: filterConfig.axis,
        onMove: (from, to, keys) =>
        {
            ReorderSubset(filter.order, kind => kind, keys, from, to);
            context.change();
        },
    });
    return context.menuNode;
}

/** Makes a button open (and close) the filter popover, right-aligned under it. */
export function BindFilter(button, filter, counts, refresh, options)
{
    button.classList.add(...ResolveComponent(kit.componentNames.filter).html.classes);
    button.dataset[kit.menu.anchorDataKey] = kit.menu.anchorDataValue;
    button.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        if (OpenMenuAnchor() === button)
        {
            CloseMenu();
            return;
        }
        CloseMenu();
        const menuNode = FilterPopover(filter, counts(), refresh, options);
        PlaceMenu(menuNode, button, true);
        AnchorMenu(button);
    });
}
