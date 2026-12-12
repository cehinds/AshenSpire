// The Layers panel: the list, its search and view choice, and the footer. It keeps its own
// state (fold, search, solo, selection) between redraws of the Inspector and draws from a model.
import config from './layers.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { VisibleRows } from './layersModel.js';

const { classes, glyphs, words, events, attributes } = config;

export const PanelState = {
    search: config.blank,
    viewChoice: config.views.current,
    folded: new Set(),
    selected: new Set(),
    anchor: null,
    solo: null,
};

function iconButton(className, glyph, title, onActivate)
{
    const button = El(DomTag.Button, className, glyph);
    button.type = config.tags.button;
    button.title = title;
    button.addEventListener(events.click, (event) =>
    {
        event.stopPropagation();
        onActivate(event);
    });
    return button;
}

function typeIcon(row)
{
    return El(DomTag.Span, classes.type, glyphs[row.type] ?? glyphs.group);
}

function foldControl(row, hasChildren, onFold)
{
    if (!hasChildren)
    {
        return El(DomTag.Span, classes.fold);
    }
    const folded = PanelState.folded.has(row.key);
    return iconButton(
        classes.fold,
        folded
            ? glyphs.closed
            : glyphs.open,
        words.foldTip,
        () => onFold(row),
    );
}

/** One row: fold, type icon, name, eye and lock; `handlers` carry what each control does. */
export function RowNode(row, hasChildren, handlers)
{
    const node = El(DomTag.Div, classes.row);
    node.setAttribute(attributes.key, row.key);
    node.style.setProperty(attributes.indent, row.isChild ? 1 : 0);
    node.classList.toggle(classes.child, Boolean(row.isChild));
    node.classList.toggle(classes.selected, PanelState.selected.has(row.key));
    node.classList.toggle(classes.hidden, row.state === config.states.hide);
    node.classList.toggle(classes.locked, Boolean(row.locked));
    node.classList.toggle(classes.group, Boolean(row.isGroup));
    const name = El(DomTag.Span, classes.name, row.label);
    name.title = row.label;
    if (row.isGroup)
    {
        node.append(foldControl(row, hasChildren, handlers.fold), typeIcon(row), name);
        return node;
    }
    name.addEventListener(events.dblclick, () => handlers.rename(row, name));
    const eye = iconButton(
        classes.eye,
        row.state === config.states.hide
            ? glyphs.eyeOff
            : glyphs.eyeOn,
        words.eyeTip,
        (event) => handlers.eye(row, event),
    );
    const lock = iconButton(
        classes.lock,
        row.locked
            ? glyphs.lockOn
            : glyphs.lockOff,
        words.lockTip,
        () => handlers.lock(row),
    );
    node.append(foldControl(row, hasChildren, handlers.fold), typeIcon(row), name, eye, lock);
    return node;
}

/** The list for a model, honouring fold and search. */
export function ListNode(model, handlers)
{
    const list = El(DomTag.Div, classes.list);
    const shown = VisibleRows(model.rows, {
        folded: PanelState.folded,
        search: PanelState.search,
    });
    if (!shown.length)
    {
        list.append(El(DomTag.Div, classes.empty, words.empty));
        return list;
    }
    const parents = new Set(model.rows.map((row) => row.parentKey));
    shown.forEach((row) => list.append(RowNode(row, parents.has(row.key), handlers)));
    return list;
}
