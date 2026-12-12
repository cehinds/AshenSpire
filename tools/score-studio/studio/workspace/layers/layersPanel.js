// The Layers panel: the list, its search and view choice, and the footer. It keeps its own
// state (fold, search, solo, selection) between redraws of the Inspector and draws from a model.
import config from './layers.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { VisibleRows } from './layersModel.js';
import { KeepRows } from '../explorer/explorerKeep.js';

const { classes, glyphs, words, events, attributes, selectors } = config;
const records = new WeakMap();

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

function foldGlyph(row)
{
    return PanelState.folded.has(row.key)
        ? glyphs.closed
        : glyphs.open;
}

function eyeGlyph(row)
{
    return row.state === config.states.hide
        ? glyphs.eyeOff
        : glyphs.eyeOn;
}

function lockGlyph(row)
{
    return row.locked
        ? glyphs.lockOn
        : glyphs.lockOff;
}

function foldControl(row, hasChildren, onFold)
{
    if (!hasChildren)
    {
        return El(DomTag.Span, classes.fold);
    }
    return iconButton(classes.fold, foldGlyph(row), words.foldTip, () => onFold(row));
}

function applyRowState(node, row)
{
    node.classList.toggle(classes.selected, PanelState.selected.has(row.key));
    node.classList.toggle(classes.hidden, row.state === config.states.hide);
    node.classList.toggle(classes.locked, Boolean(row.locked));
}

function nameNode(row, live, handlers)
{
    const name = El(DomTag.Span, classes.name, row.label);
    name.title = row.label;
    if (!row.isGroup)
    {
        name.addEventListener(events.dblclick, () => handlers.rename(live(), name));
    }
    return name;
}

function setText(node, text)
{
    if (node && node.textContent !== text)
    {
        node.textContent = text;
    }
}

/** One row: fold, type icon, name, eye and lock; `handlers` carry what each control does. */
export function RowNode(row, hasChildren, handlers)
{
    const live = () => handlers.rowByKey(row.key) ?? row;
    const node = El(DomTag.Div, classes.row);
    node.setAttribute(attributes.key, row.key);
    node.style.setProperty(attributes.indent, row.isChild ? 1 : 0);
    node.classList.toggle(classes.child, Boolean(row.isChild));
    node.classList.toggle(classes.group, Boolean(row.isGroup));
    applyRowState(node, row);
    const fold = foldControl(row, hasChildren, () => handlers.fold(live()));
    const name = nameNode(row, live, handlers);
    if (row.isGroup)
    {
        node.append(fold, typeIcon(row), name);
        return node;
    }
    const eye = iconButton(
        classes.eye,
        eyeGlyph(row),
        words.eyeTip,
        (event) => handlers.eye(live(), event),
    );
    const lock = iconButton(
        classes.lock,
        lockGlyph(row),
        words.lockTip,
        () => handlers.lock(live()),
    );
    node.append(fold, typeIcon(row), name, eye, lock);
    return node;
}

// A kept row only has its classes and glyphs touched; a rename left open is closed again.
function patchRow(node, row, hasChildren, handlers)
{
    applyRowState(node, row);
    if (hasChildren)
    {
        setText(node.querySelector(selectors.fold), foldGlyph(row));
    }
    setText(node.querySelector(selectors.eye), eyeGlyph(row));
    setText(node.querySelector(selectors.lock), lockGlyph(row));
    node.querySelector(selectors.rename)
        ?.replaceWith(nameNode(row, () => handlers.rowByKey(row.key) ?? row, handlers));
}

function rowSignature(row, hasChildren)
{
    return JSON.stringify([row.label, row.type, row.isChild, row.isGroup, hasChildren]);
}

/** An empty list node; FillList keeps its rows between draws. */
export function ListNode()
{
    return El(DomTag.Div, classes.list);
}

/** Puts the rows the model shows in the list, keeping each row whose key and look are the same. */
export function FillList(list, model, handlers)
{
    const shown = VisibleRows(model.rows, {
        folded: PanelState.folded,
        search: PanelState.search,
    });
    const parents = new Set(model.rows.map((row) => row.parentKey));
    const entries = shown.map((row) => ({
        key: row.key,
        signature: rowSignature(row, parents.has(row.key)),
        build: () => RowNode(row, parents.has(row.key), handlers),
        patch: (node) => patchRow(node, row, parents.has(row.key), handlers),
    }));
    records.set(list, KeepRows(list, [], records.get(list) ?? new Map(), entries));
    if (!shown.length)
    {
        list.append(El(DomTag.Div, classes.empty, words.empty));
    }
}
