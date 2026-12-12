// One dropdown for values: a plain list, or searchable when it is long or typed into.
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { El } from './el.js';
import { LabelTip } from './kitHost.js';
import { AnchorMenu, CloseMenu, OpenMenuAnchor, PlaceMenu } from './menu.js';

const { menu, picker, textKeys } = kit;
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
    const hint = (choice.hint || '').toLowerCase();
    const group = (choice.group || '').toLowerCase();
    const value = String(choice.value ?? '').toLowerCase();
    return label.includes(query)
        || tip.includes(query)
        || hint.includes(query)
        || group.includes(query)
        || value.includes(query);
}

function buildThumbNode(choice)
{
    const wrap = El(DomTag.Span, classes.thumbWrap);
    if (choice.thumbUrl)
    {
        const image = El(DomTag.Image, classes.thumb);
        image.alt = '';
        image.addEventListener(DomEvent.Error, () =>
        {
            image.hidden = true;
        });
        image.src = choice.thumbUrl;
        wrap.append(image);
    }
    return wrap;
}

function buildSwatchNode(swatch)
{
    const isNone = swatch === picker.swatchNoneValue;
    const node = El(
        DomTag.Span,
        isNone
            ? [classes.swatch, classes.swatchNone].join(kit.classSeparator)
            : classes.swatch,
    );
    if (!isNone)
    {
        node.style.background = swatch;
    }
    return node;
}

function buildPreviewStage()
{
    const stage = El(DomTag.Div, classes.preview);
    const image = El(DomTag.Image, classes.previewImage);
    image.alt = '';
    image.addEventListener(DomEvent.Error, () =>
    {
        image.hidden = true;
    });
    const meta = El(DomTag.Div, classes.previewMeta);
    const label = El(DomTag.Div, classes.previewLabel);
    const id = El(DomTag.Div, classes.previewId);
    meta.append(label, id);
    stage.append(image, meta);
    return {
        node: stage,
        update: (choice) =>
        {
            if (!choice)
            {
                stage.hidden = true;
                return;
            }
            stage.hidden = false;
            if (choice.thumbUrl)
            {
                image.src = choice.thumbUrl;
                image.hidden = false;
            }
            else
            {
                image.removeAttribute(picker.srcAttribute);
                image.hidden = true;
            }
            label.textContent = String(choice.label ?? '');
            id.textContent = String(choice.hint ?? '');
        },
    };
}

function buildChoiceRow(choice, index, current, view)
{
    const rowClass = choice.value === current
        ? [classes.item, classes.current].join(kit.classSeparator)
        : classes.item;
    const row = El(DomTag.Div, rowClass);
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
    if (view.options.showThumbs || choice.thumbUrl)
    {
        row.append(buildThumbNode(choice));
    }
    if (choice.swatch)
    {
        row.append(buildSwatchNode(choice.swatch));
    }
    const hint = choice.value === current
        ? picker.checkGlyph
        : choice.hint || '';
    row.append(
        El(DomTag.Span, classes.label, String(choice.label)),
        El(DomTag.Span, classes.hint, hint),
    );
    if (view.preview || view.options.onHover)
    {
        row.addEventListener(DomEvent.PointerEnter, () =>
        {
            view.preview?.update(choice);
            view.options.onHover?.(choice);
        });
    }
    row.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        view.pick(choice.value);
    });
    return row;
}

function buildTypedRow(typed, pick)
{
    const row = El(DomTag.Div, classes.item);
    row.dataset[picker.typedDataKey] = String(typed);
    row.append(
        El(DomTag.Span, '', StudioText(textKeys.pickerUse, { value: typed })),
        El(DomTag.Span, classes.hint, ''),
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
    const search = El(DomTag.Input, classes.input);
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
    return El(DomTag.Div, classes.empty, StudioText(textKeys.pickerRange, range));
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

// Adds a custom text row when allowCustom is enabled and the typed value is not already listed.
function addTypedCustom(view, rawQuery, shown)
{
    if (!view.options.allowCustom || !rawQuery)
    {
        return null;
    }
    const lower = rawQuery.toLowerCase();
    const exact = shown.findIndex((choice) =>
        String(choice.value ?? '').toLowerCase() === lower
        || String(choice.label ?? '').toLowerCase() === lower);
    if (exact >= FIRST_ROW)
    {
        return exact;
    }
    view.list.append(buildTypedRow(rawQuery, view.pick));
    return shown.length;
}

// A row for a typed name no choice has, so a picker can make the thing instead of saying no match.
function addCreateRow(view, rawQuery, shown)
{
    const create = view.options.create;
    if (!create || !rawQuery)
    {
        return;
    }
    const lower = rawQuery.toLowerCase();
    const exact = shown.some((choice) =>
        String(choice.value ?? '').toLowerCase() === lower
        || String(choice.label ?? '').toLowerCase() === lower);
    if (exact)
    {
        return;
    }
    const row = El(DomTag.Div, classes.item);
    row.dataset[picker.createDataKey] = rawQuery;
    row.title = create.tip || '';
    row.append(El(DomTag.Span, '', create.label(rawQuery)));
    row.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        CloseMenu();
        create.run(rawQuery);
    });
    view.list.append(row);
}

function appendChoiceRows(list, shown, choices, current, view, grouped)
{
    if (!grouped)
    {
        for (const choice of shown)
        {
            list.append(buildChoiceRow(choice, choices.indexOf(choice), current, view));
        }
        return;
    }
    let lastGroup = null;
    for (const choice of shown)
    {
        const group = choice.group || '';
        if (group && group !== lastGroup)
        {
            list.append(El(DomTag.Div, menu.classes.head, group));
            lastGroup = group;
        }
        list.append(buildChoiceRow(choice, choices.indexOf(choice), current, view));
    }
}

// Redraws the list for the current query and picks the active row.
function drawList(view)
{
    const { list, search, choices, current, options } = view;
    const rawQuery = search
        ? search.value.trim()
        : '';
    const query = rawQuery.toLowerCase();
    list.replaceChildren();
    const shown = options.rank && query
        ? options.rank(choices, query)
        : choices.filter(choice => choiceMatches(choice, query));
    const showGroups = Boolean(options.grouped) && !query;
    appendChoiceRows(list, shown, choices, current, view, showGroups);
    addCreateRow(view, rawQuery, shown);
    const typed = typedNumberOf(options, query);
    const customAt = typed === null
        ? addTypedCustom(view, rawQuery, shown)
        : null;
    const currentAt = Math.max(FIRST_ROW, shown.findIndex(choice => choice.value === current));
    view.active = typed !== null
        ? addTypedNumber(view, typed, shown)
        : customAt !== null
            ? customAt
            : currentAt;
    view.shown = shown;
    if (list.children.length === 0)
    {
        list.append(El(DomTag.Div, classes.empty, StudioText(textKeys.pickerEmpty)));
    }
    highlightRow(view);
}

function rowsOf(view)
{
    const rows = [...view.list.querySelectorAll(picker.rowSelector)];
    if (view.actionRow)
    {
        rows.push(view.actionRow);
    }
    return rows;
}

// One pinned row under the list; it ignores the search and closes the picker before it runs.
function buildActionRow(action)
{
    const row = El(DomTag.Div, [classes.item, classes.action].join(kit.classSeparator));
    row.append(El(DomTag.Span, classes.label, action.label));
    row.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        CloseMenu();
        action.run();
    });
    return row;
}

function highlightRow(view)
{
    const rows = rowsOf(view);
    rows.forEach((node, index) => node.classList.toggle(classes.active, index === view.active));
    rows[view.active]?.scrollIntoView?.(picker.scrollOptions);
    const activeChoice = view.shown?.[view.active] ?? null;
    if (view.preview)
    {
        view.preview.update(activeChoice);
    }
    view.options.onHover?.(activeChoice);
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

/**
 * Opens a dropdown at the anchor; a second click closes it. Choices: value, label, tip, hint.
 * options.action = { label, run } adds one pinned row under the list. options.create = { label(text),
 * tip, run(text) } adds a row for a typed name no choice has.
 */
export function ValuePicker(anchor, choices, current, onPick, options = {})
{
    const settings = { ...DEFAULT_OPTIONS, ...options };
    if (OpenMenuAnchor() === anchor)
    {
        CloseMenu();
        return;
    }
    CloseMenu();
    const menuNode = El(DomTag.Div, classes.menu);
    if (settings.showThumbs)
    {
        menuNode.classList.add(classes.hasThumbs);
    }
    const preview = settings.showThumbs
        ? buildPreviewStage()
        : null;
    const view = {
        list: El(DomTag.Div, classes.list),
        search: settings.searchable
            ? buildSearch(settings)
            : null,
        preview,
        choices,
        shown: choices,
        current,
        options: settings,
        active: FIRST_ROW,
        pick: value =>
        {
            settings.onHover?.(null);
            CloseMenu();
            onPick(value);
        },
    };
    if (settings.onHover)
    {
        menuNode.addEventListener(DomEvent.PointerLeave, () => settings.onHover(null));
    }
    if (view.search)
    {
        menuNode.append(view.search);
        view.search.addEventListener(DomEvent.Input, () => drawList(view));
    }
    if (preview)
    {
        menuNode.append(preview.node);
    }
    menuNode.append(view.list);
    if (settings.action)
    {
        view.actionRow = buildActionRow(settings.action);
        menuNode.append(view.actionRow);
    }
    const keyTarget = view.search || menuNode;
    keyTarget.addEventListener(DomEvent.KeyDown, event => onPickerKey(view, event));
    menuNode.tabIndex = picker.menuTabIndex;
    menuNode.addEventListener(DomEvent.Click, event => event.stopPropagation());
    drawList(view);
    PlaceMenu(menuNode, anchor);
    AnchorMenu(anchor);
    keyTarget.focus();
}
