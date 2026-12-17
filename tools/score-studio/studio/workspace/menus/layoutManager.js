// Window > Manage layouts: one dialog that lists every layout, built-in then saved, with dense
// one-line rows and the buttons that act on the selected row. See layoutManagerActions.js.
import kit from '../config/kit.json' with { type: 'json' };
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';
import { IsDefaultLayout } from '../panels/panelsLayoutLibrary.js';
import {
    AllLayouts,
    LayoutKey,
    SavedLayoutHint,
} from '../panels/panelsLayoutsModel.js';
import {
    GetDefaultLayoutKey,
    GetLayoutName,
    GetSavedLayouts,
} from '../panels/panelsStore.js';
import { ApplyWindowLayout } from './layoutActions.js';
import {
    ActionContext,
    ManagerActions,
} from './layoutManagerActions.js';
import {
    ManagerText,
    ManagerWords,
} from './layoutManagerText.js';

const { classSeparator } = kit;
const { manager } = layoutManager;
const { classes, attributes } = manager;
const { glyphs } = topbar;
const STEP = 1;
const NOT_SAVED = -1;

function rowTip(layout, context)
{
    const savedIndex = context.saved.indexOf(layout);
    if (savedIndex === NOT_SAVED)
    {
        return layout.note;
    }
    return `${ManagerText(ManagerWords.savedTip)} ${SavedLayoutHint(savedIndex)}`.trim();
}

function currentMark(layout)
{
    const isCurrent = GetLayoutName() === layout.name;
    const mark = El(DomTag.Span, classes.current, isCurrent
        ? glyphs.selected
        : '');
    if (isCurrent)
    {
        mark.title = ManagerText(ManagerWords.currentMark);
    }
    return mark;
}

function rowParts(layout, context)
{
    const kind = context.saved.includes(layout)
        ? ManagerWords.saved
        : ManagerWords.builtIn;
    const parts = [
        currentMark(layout),
        El(DomTag.Span, classes.name, layout.name),
    ];
    if (IsDefaultLayout(context.saved, GetDefaultLayoutKey(), layout))
    {
        parts.push(El(DomTag.Span, classes.mark, ManagerText(ManagerWords.defaultMark)));
    }
    parts.push(El(DomTag.Span, classes.kind, ManagerText(kind)));
    return parts;
}

function buildRow(layout, context)
{
    const selected = layout === context.layout;
    const row = El(DomTag.Button, selected
        ? `${classes.row} ${classes.selected}`
        : classes.row);
    row.setAttribute(DomAttr.type, InputType.button);
    row.setAttribute(DomAttr.role, attributes.rowRole);
    row.setAttribute(DomAttr.ariaSelected, String(selected));
    row.dataset[attributes.dataKey] = LayoutKey(layout);
    row.title = rowTip(layout, context);
    row.append(...rowParts(layout, context));
    return row;
}

function buildActionButton(entry, context, run)
{
    const action = ManagerActions[entry.id];
    const button = El(DomTag.Button, classes.action, ManagerText(entry.label));
    button.setAttribute(DomAttr.type, InputType.button);
    button.title = ManagerText(entry.tip);
    button.disabled = !action.enabled(context);
    button.addEventListener(DomEvent.Click, () => run(action));
    return button;
}

function selectedRow(list)
{
    return list.querySelector(`.${classes.selected}`);
}

function stepSelection(state, step)
{
    const context = ActionContext(state.selectedKey);
    const index = context.layouts.indexOf(context.layout) + step;
    const target = context.layouts[index];
    if (target)
    {
        state.selectedKey = LayoutKey(target);
    }
}

function createParts()
{
    const list = El(DomTag.Div, classes.list);
    list.setAttribute(DomAttr.role, attributes.listRole);
    return { list, actions: El(DomTag.Div, classes.actions) };
}

function render(parts, state, focusRow)
{
    const context = ActionContext(state.selectedKey);
    state.selectedKey = LayoutKey(context.layout);
    const run = async (action) =>
    {
        const next = await action.run(ActionContext(state.selectedKey));
        if (next)
        {
            state.selectedKey = next;
        }
        render(parts, state, true);
    };
    parts.list.replaceChildren(...context.layouts.map((layout) => buildRow(layout, context)));
    parts.actions.replaceChildren(...manager.actions.list
        .map((entry) => buildActionButton(entry, context, run)));
    if (focusRow)
    {
        selectedRow(parts.list)?.focus();
    }
}

function bindList(parts, state)
{
    parts.list.addEventListener(DomEvent.Click, (event) =>
    {
        const row = event.target.closest(`.${classes.row}`);
        if (row)
        {
            state.selectedKey = row.dataset[attributes.dataKey];
            render(parts, state, true);
        }
    });
    parts.list.addEventListener(DomEvent.DoubleClick, () =>
    {
        ApplyWindowLayout(ActionContext(state.selectedKey).layout);
        render(parts, state, true);
    });
    parts.list.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const step = {
            [KeyName.ArrowUp]: -STEP,
            [KeyName.ArrowDown]: STEP,
        }[event.key];
        if (step)
        {
            event.preventDefault();
            stepSelection(state, step);
            render(parts, state, true);
        }
    });
}

function currentKey()
{
    const current = AllLayouts(GetSavedLayouts())
        .find((layout) => layout.name === GetLayoutName());
    return current
        ? LayoutKey(current)
        : null;
}

function fillManager(box)
{
    box.classList.add(...classes.box.split(classSeparator));
    const parts = createParts();
    const state = { selectedKey: currentKey() };
    bindList(parts, state);
    box.append(parts.list, parts.actions);
    render(parts, state, false);
    return {
        enterConfirms: false,
        read: () => true,
        focus: () => selectedRow(parts.list)?.focus(),
    };
}

/** Opens the layout manager; resolves when it is closed. */
export function OpenLayoutManager()
{
    return CustomModal({
        title: ManagerText(ManagerWords.title),
        text: ManagerText(ManagerWords.intro),
        confirm: ManagerText(ManagerWords.close),
        cancelLabel: '',
        fill: fillManager,
    });
}
