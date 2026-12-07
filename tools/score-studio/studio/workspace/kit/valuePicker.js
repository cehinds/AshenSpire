// One dropdown for values: a plain list, or searchable when it is long or typed into.
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, KeyName } from '../../kit/dom.js';
import { El } from './el.js';
import { LabelTip } from './kitHost.js';
import { AnchorMenu, CloseMenu, OpenMenuAnchor, PlaceMenu } from './menu.js';

const { picker, menu, tags, textKeys } = kit;
const { classes } = picker;
const DEFAULT_OPTIONS = { searchable: true };
const FIRST_ROW = 0;

function choiceMatches(choice, query)
{
    if (!query)
    {
        return true;
    }
    const label = String(choice.label).toLowerCase();
    const tip = (choice.tip || '').toLowerCase();
    const group = (choice.group || '').toLowerCase();
    const value = String(choice.value ?? '').toLowerCase();
    return label.includes(query)
        || tip.includes(query)
        || group.includes(query)
        || value.includes(query);
}

function buildChoiceRow(choice, index, current, pick)
{
    const currentClass = choice.value === current
        ? ` ${classes.current}`
        : '';
    const row = El(tags.div, classes.item + currentClass);
    const tip = choice.tip || LabelTip(choice.label);
    if (tip)
    {
        row.title = tip;
    }
    row.dataset[picker.indexDataKey] = index;
    if (choice.drag)
    {
        // A choice that can be dragged (a status into the fight) carries its payload for the drop.
        row.draggable = true;
        row.setAttribute(picker.dragAttribute, JSON.stringify(choice.drag));
    }
    const hint = choice.value === current
        ? picker.checkGlyph
        : choice.hint || '';
    row.append(El(tags.span, '', String(choice.label)), El(tags.span, classes.hint, hint));
    row.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        pick(choice.value);
    });
    return row;
}

function buildTypedRow(typed, pick)
{
    const row = El(tags.div, classes.item);
    row.dataset[picker.typedDataKey] = String(typed);
    row.append(
        El(tags.span, '', StudioText(textKeys.pickerUse, { value: typed })),
        El(tags.span, classes.hint, ''),
    );
    row.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        pick(typed);
    });
    return row;
}

function buildSearch(options)
{
    const search = El(tags.input, classes.input);
    search.placeholder = options.placeholder || StudioText(textKeys.pickerSearch);
    search.setAttribute(
        picker.ariaLabelAttribute,
        options.placeholder || StudioText(textKeys.pickerSearchLabel),
    );
    return search;
}

// The number typed into the search box, or null when the picker takes none or it is not one.
function typedNumberOf(options, query)
{
    if (!options.allowNumber || query === '')
    {
        return null;
    }
    const typed = Number(query);
    return Number.isFinite(typed)
        ? typed
        : null;
}

function isAllowed(range, typed)
{
    if (!range)
    {
        return true;
    }
    const isWhole = !range.whole || Number.isInteger(typed);
    return isWhole && typed >= range.min && typed <= range.max;
}

function buildRangeRow(range)
{
    return El(tags.div, classes.empty, StudioText(textKeys.pickerRange, range));
}

// Adds the typed number as a row (or says what is allowed) and returns the row to make active.
function addTypedNumber(view, typed, shown)
{
    const exact = shown.findIndex((choice) => choice.value === typed);
    if (exact >= FIRST_ROW)
    {
        return exact;
    }
    if (!isAllowed(view.options.range, typed))
    {
        view.list.append(buildRangeRow(view.options.range));
        return FIRST_ROW;
    }
    view.list.append(buildTypedRow(typed, view.pick));
    return shown.length;
}

function appendChoiceRows(list, shown, choices, current, pick, grouped)
{
    if (!grouped)
    {
        for (const choice of shown)
        {
            list.append(buildChoiceRow(choice, choices.indexOf(choice), current, pick));
        }
        return;
    }
    let lastGroup = null;
    for (const choice of shown)
    {
        const group = choice.group || '';
        if (group && group !== lastGroup)
        {
            list.append(El(tags.div, menu.classes.head, group));
            lastGroup = group;
        }
        list.append(buildChoiceRow(choice, choices.indexOf(choice), current, pick));
    }
}

// Redraws the list for the current query and picks the active row.
function drawList(view)
{
    const { list, search, choices, current, options } = view;
    const query = search
        ? search.value.trim().toLowerCase()
        : '';
    list.replaceChildren();
    const shown = options.rank && query
        ? options.rank(choices, query)
        : choices.filter(choice => choiceMatches(choice, query));
    const showGroups = Boolean(options.grouped) && !query;
    appendChoiceRows(list, shown, choices, current, view.pick, showGroups);
    const typed = typedNumberOf(options, query);
    const currentAt = Math.max(FIRST_ROW, shown.findIndex(choice => choice.value === current));
    view.active = typed === null
        ? currentAt
        : addTypedNumber(view, typed, shown);
    if (list.children.length === 0)
    {
        list.append(El(tags.div, classes.empty, StudioText(textKeys.pickerEmpty)));
    }
    highlightRow(view);
}

function rowsOf(view)
{
    return [...view.list.querySelectorAll(picker.rowSelector)];
}

function highlightRow(view)
{
    const rows = rowsOf(view);
    rows.forEach((node, index) => node.classList.toggle(classes.active, index === view.active));
    rows[view.active]?.scrollIntoView?.(picker.scrollOptions);
}

function onPickerKey(view, event)
{
    const rows = rowsOf(view);
    if (event.key === KeyName.ArrowDown)
    {
        event.preventDefault();
        view.active = Math.min(view.active + 1, rows.length - 1);
        highlightRow(view);
    }
    if (event.key === KeyName.ArrowUp)
    {
        event.preventDefault();
        view.active = Math.max(view.active - 1, FIRST_ROW);
        highlightRow(view);
    }
    if (event.key === KeyName.Enter && rows[view.active])
    {
        event.preventDefault();
        rows[view.active].click();
    }
}

/** Opens a dropdown at the anchor; a second click closes it. Choices: value, label, tip, hint. */
export function ValuePicker(anchor, choices, current, onPick, options = {})
{
    const settings = { ...DEFAULT_OPTIONS, ...options };
    if (OpenMenuAnchor() === anchor)
    {
        CloseMenu();
        return;
    }
    CloseMenu();
    const menuNode = El(tags.div, classes.menu);
    const view = {
        list: El(tags.div, classes.list),
        search: settings.searchable
            ? buildSearch(settings)
            : null,
        choices,
        current,
        options: settings,
        active: FIRST_ROW,
        pick: value =>
        {
            CloseMenu();
            onPick(value);
        },
    };
    if (view.search)
    {
        menuNode.append(view.search);
        view.search.addEventListener(DomEvent.Input, () => drawList(view));
    }
    menuNode.append(view.list);
    const keyTarget = view.search || menuNode;
    keyTarget.addEventListener(DomEvent.KeyDown, event => onPickerKey(view, event));
    menuNode.tabIndex = picker.menuTabIndex;
    menuNode.addEventListener(DomEvent.Click, event => event.stopPropagation());
    drawList(view);
    PlaceMenu(menuNode, anchor);
    AnchorMenu(anchor);
    keyTarget.focus();
}
