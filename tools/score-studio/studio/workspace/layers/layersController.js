// Keeps the Layers panel alive across Inspector redraws: one root node, redrawn from a fresh
// model when the card, the content or the face selection changes.
import config from './layers.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { ContextMenu } from '../../kit/contextMenu.js';
import { FaceMenuItemsFor, RunFaceMenuAction } from '../../faceContextMenu.js';
import { El } from '../kit/el.js';
import { BarNode, FooterNode } from './layersControls.js';
import { BuildLayerModel } from './layersRows.js';
import { PartsUnder, RowIsSelected, UseLockedParts } from './layersFace.js';
import {
    EyeClick,
    FooterHandlers,
    LockClick,
    MoveRow,
    ReorderByKeys,
    RenameInPlace,
    SelectedRows,
    SelectRow,
} from './layersHandlers.js';
import { FillList, ListNode, PanelState } from './layersPanel.js';
import { InspectedCard } from '../inspector/inspectorState.js';
import { HeightOf, ResizeHandle, StyleRoot } from './layersHeight.js';

const { classes, events, attributes, menu: menuConfig, moves, shortcuts, retry } = config;
const roots = new Map();
let current = null;
let timer = 0;
let retries = 0;
let menu = null;
const sorters = new WeakMap();
const frames = new WeakMap();
const layerActionIds = new Set(menuConfig.layerItems.map((item) => item.action));

function afterAction(work)
{
    Promise.resolve(work).then(() => Redraw(true));
}

function singleSelected()
{
    const rows = SelectedRows(current.model);
    return rows.length === 1
        ? rows[0]
        : null;
}

function rowByKey(key)
{
    return current?.model.rows.find((shown) => shown.key === key);
}

const handlers = {
    rowByKey,
    rename: (row, node) => RenameInPlace(row, node, () => Redraw(true)),
    eye: (row, event) => afterAction(EyeClick(current.model, row, event)),
    lock: (row) => afterAction(LockClick(current.model, row)),
    fold: (row) =>
    {
        if (PanelState.folded.has(row.key))
        {
            PanelState.folded.delete(row.key);
        }
        else
        {
            PanelState.folded.add(row.key);
        }
        Draw();
    },
};

function layerAction(action)
{
    const row = singleSelected() ?? SelectedRows(current.model)[0];
    if (!row)
    {
        return;
    }
    if (moves[action])
    {
        afterAction(MoveRow(current.model, row, moves[action]));
    }
    if (action === config.actions.hide)
    {
        afterAction(EyeClick(current.model, row, {}));
    }
    if (action === config.actions.lock)
    {
        afterAction(LockClick(current.model, row));
    }
}

function openMenu(event)
{
    const rowNode = event.target.closest(`[${attributes.key}]`);
    const row = rowByKey(rowNode?.dataset.layerKey);
    if (!row)
    {
        return;
    }
    event.preventDefault();
    const entry = row.entries?.[0];
    const parts = entry
        ? PartsUnder(current.model.face, entry.element)
        : [];
    const faceItems = entry
        ? [...FaceMenuItemsFor(entry, parts), { separator: true }]
        : [];
    menu ??= new ContextMenu({
        doc: document,
        resolve: () => null,
        run: (action, args) => (layerActionIds.has(action)
            ? layerAction(action)
            : RunFaceMenuAction(action, args, { entry, parts })),
    });
    menu.Open({
        x: event.clientX,
        y: event.clientY,
        items: [...faceItems, ...menuConfig.layerItems],
        context: { layer: true },
        layer: document.body,
    });
}

function shortcutFor(event)
{
    return Object.entries(shortcuts)
        .filter(([, shortcut]) => typeof shortcut === config.tags.objectType)
        .find(([id, shortcut]) => (event.key === shortcut.key
            || config.shortcutAliases[id]?.includes(event.key))
            && event.shiftKey === shortcut.shift)?.[0];
}

function onKey(event)
{
    const modified = config.keys.toggle.some((key) => event[key]);
    const action = modified && current
        ? shortcutFor(event)
        : null;
    if (!action)
    {
        return;
    }
    event.preventDefault();
    layerAction(action);
}

// SortableJS (vendored, Studio only) does the dragging, animation and drop indicator; its end
// event hands the new top-level order to one labelled undo step.
function bindDrag(list, root)
{
    const Sortable = globalThis[config.sortable.global];
    if (!Sortable)
    {
        return;
    }
    const topKeys = () => [...list.querySelectorAll(config.sortable.draggable)]
        .map((node) => node.getAttribute(attributes.key));
    sorters.get(root)?.destroy();
    const sorter = Sortable.create(list, {
        animation: config.sortable.animationMs,
        draggable: config.sortable.draggable,
        filter: config.sortable.filter,
        ghostClass: classes.dragging,
        onEnd: (event) => afterAction(ReorderByKeys(
            current.model,
            event.item.getAttribute(attributes.key),
            topKeys(),
        )),
    });
    sorters.set(root, sorter);
}

function listNode(root)
{
    const list = ListNode();
    list.addEventListener(events.click, (event) =>
    {
        const rowNode = event.target.closest(`[${attributes.key}]`);
        const row = rowByKey(rowNode?.dataset.layerKey);
        if (row && !event.target.closest(config.tags.button))
        {
            SelectRow(current.model, row, event);
            Draw();
        }
    });
    list.addEventListener(events.contextmenu, openMenu);
    bindDrag(list, root);
    return list;
}

// The bar, the list and the resize handle are built once per root; a draw only fills the list
// (keeping its rows) and replaces the footer, which follows the selection.
function frameOf(root)
{
    const known = frames.get(root);
    if (known)
    {
        return known;
    }
    const frame = {
        list: listNode(root),
        footer: null,
    };
    root.replaceChildren(
        BarNode(PanelState, () => Redraw(true)),
        frame.list,
        ResizeHandle(root),
    );
    frames.set(root, frame);
    return frame;
}

function drawRoot(root)
{
    const frame = frameOf(root);
    FillList(frame.list, current.model, handlers);
    const footer = FooterNode(singleSelected(), FooterHandlers(current.model));
    if (frame.footer)
    {
        frame.footer.replaceWith(footer);
    }
    else
    {
        root.append(footer);
    }
    frame.footer = footer;
}

function Draw()
{
    if (current?.model)
    {
        roots.forEach(drawRoot);
    }
}

function syncSelectionFromFace()
{
    if (!current?.model)
    {
        return;
    }
    PanelState.selected = new Set(current.model.rows.filter(RowIsSelected).map((row) => row.key));
    Draw();
}

/** Rebuilds the model from the files and the face, then draws. */
export async function Redraw(reload)
{
    if (!current)
    {
        return;
    }
    current.card = InspectedCard() ?? current.card;
    if (!roots.size || !current?.card || (!reload && current.model))
    {
        return;
    }
    const request = {};
    current.request = request;
    const model = await BuildLayerModel(current.card, PanelState.viewChoice);
    if (!model || current?.request !== request)
    {
        return;
    }
    current.model = model;
    UseLockedParts(model.rows);
    Draw();
    if (!model.face && retries < retry.max)
    {
        retries += 1;
        clearTimeout(timer);
        timer = setTimeout(() => Redraw(true), retry.delayMs);
    }
}

function scheduleRedraw()
{
    clearTimeout(timer);
    timer = setTimeout(() => Redraw(true), events.refreshMs);
}

function createRoot()
{
    const node = El(DomTag.Div, classes.root);
    node.tabIndex = 0;
    StyleRoot(node, HeightOf());
    node.addEventListener(events.keydown, onKey);
    return node;
}

function listenOnce()
{
    if (roots.size === 1)
    {
        window.addEventListener(events.selection, syncSelectionFromFace);
        window.addEventListener(events.sync, scheduleRedraw);
    }
}

/** The panel's root named `place` for this card, drawn; the caller puts it in the page. */
export function MountLayers(card, place)
{
    if (!roots.has(place))
    {
        roots.set(place, createRoot());
        listenOnce();
    }
    retries = 0;
    current = {
        card,
        model: current?.card === card
            ? current.model
            : null,
    };
    if (!current.model)
    {
        roots.forEach(root =>
        {
            frames.delete(root);
            root.replaceChildren();
        });
    }
    Redraw(true);
    return roots.get(place);
}
