// The tree inside the Labels window: one row per label with a caret, a checkbox, its code and
// name, how many labels are inside, and Only. Rows drag onto another row to move, and a
// right-click opens that label's menu. Redrawn from the tree whenever it changes.
import debug from '../../config/debug.json' with { type: 'json' };
import { StudioText } from '../../../../studioText.js';
import { El, Pixels } from '../../kit/el.js';
import { ShowMenu } from '../../kit/menu.js';
import { CurrentTree } from '../labelModel.js';
import { LabelStore } from './labelRuntime.js';
import { LabelMenuEntries } from './labelsMenu.js';
import {
    DescendantKeys,
    OnlyChoice,
    WouldLoop,
} from './labelTree.js';

const { labelsModal } = debug;
const { classes, tags } = labelsModal;
const TEXT_ROOT = 'workspaceDebug.labels.modal';
const NO_PARENT = null;
const TOP_LEVEL = '';

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function ownChoice(entry)
{
    const choice = LabelStore.Choice();
    return Object.hasOwn(choice, entry.key)
        ? choice[entry.key]
        : entry.defaultVisible;
}

function matches(entry, query)
{
    const haystack = `${entry.code} ${entry.name} ${entry.key}`.toLowerCase();
    return haystack.includes(query);
}

function shownEntries(tree, view)
{
    const query = view.query.trim().toLowerCase();
    const keep = new Set();
    if (query)
    {
        tree.entries.filter((entry) => matches(entry, query)).forEach((entry) =>
        {
            for (let at = entry; at; at = tree.byKey.get(at.parentKey))
            {
                keep.add(at.key);
            }
        });
    }
    const rows = [];
    const walk = (entry, depth) =>
    {
        const open = query || view.expanded.has(entry.key);
        rows.push({
            entry,
            depth,
        });
        if (open)
        {
            (tree.children.get(entry.key) ?? [])
                .filter((child) => !query || keep.has(child.key))
                .forEach((child) => walk(child, depth + 1));
        }
    };
    (tree.children.get(NO_PARENT) ?? [])
        .filter((entry) => !query || keep.has(entry.key))
        .forEach((entry) => walk(entry, 0));
    return rows;
}

function moveTo(dragKey, targetKey, tree)
{
    const entry = tree.byKey.get(dragKey);
    if (!entry || WouldLoop(tree, dragKey, targetKey || NO_PARENT))
    {
        return;
    }
    const isDefault = (targetKey || NO_PARENT) === entry.defaultParentKey;
    LabelStore.SetParent(dragKey, isDefault
        ? NO_PARENT
        : targetKey);
}

function bindDrop(row, targetKey, view)
{
    const canDrop = () => view.dragKey
        && !WouldLoop(CurrentTree(), view.dragKey, targetKey || NO_PARENT);
    row.addEventListener(labelsModal.dragOver, (event) =>
    {
        scrollNearEdge(view.list, event);
        if (canDrop())
        {
            event.preventDefault();
            row.classList.add(classes.dropOn);
        }
    });
    row.addEventListener(labelsModal.dragLeave, () => row.classList.remove(classes.dropOn));
    row.addEventListener(labelsModal.drop, (event) =>
    {
        event.preventDefault();
        row.classList.remove(classes.dropOn);
        if (canDrop())
        {
            view.expanded.add(targetKey);
            moveTo(view.dragKey, targetKey, CurrentTree());
        }
    });
}

function scrollNearEdge(list, event)
{
    const box = list.getBoundingClientRect();
    const { edgePx, stepPx } = labelsModal.autoScroll;
    if (event.clientY < box.top + edgePx)
    {
        list.scrollTop -= stepPx;
    }
    if (event.clientY > box.bottom - edgePx)
    {
        list.scrollTop += stepPx;
    }
}

function bindDrag(row, entry, view)
{
    row.setAttribute(labelsModal.draggable, true);
    row.addEventListener(labelsModal.dragStart, (event) =>
    {
        view.dragKey = entry.key;
        event.dataTransfer.setData(labelsModal.dragType, entry.key);
        event.dataTransfer.effectAllowed = labelsModal.dragEffect;
    });
    row.addEventListener(labelsModal.dragEnd, () =>
    {
        view.dragKey = null;
    });
}

function caretFor(entry, tree, view)
{
    const hasChildren = (tree.children.get(entry.key) ?? []).length > 0;
    const caret = El(tags.caret, classes.caret, labelsModal.caretLeaf);
    if (!hasChildren)
    {
        return caret;
    }
    caret.textContent = view.expanded.has(entry.key)
        ? labelsModal.caretOpen
        : labelsModal.caretShut;
    caret.title = words('expandTip');
    caret.addEventListener(labelsModal.click, (event) =>
    {
        event.stopPropagation();
        if (!view.expanded.delete(entry.key))
        {
            view.expanded.add(entry.key);
        }
        view.refresh();
    });
    return caret;
}

function checkFor(entry)
{
    const check = El(tags.check, classes.check);
    check.type = labelsModal.checkType;
    check.checked = ownChoice(entry);
    check.title = words('checkTip');
    check.addEventListener(labelsModal.change, () => LabelStore.SetOne(entry.key, check.checked));
    return check;
}

function onlyButton(entry, tree)
{
    const only = El(tags.only, classes.only, words('only'));
    only.title = words('onlyTip');
    only.addEventListener(labelsModal.click, (event) =>
    {
        event.stopPropagation();
        LabelStore.SetChoice(OnlyChoice(tree, entry.key));
    });
    return only;
}

function badgesFor(entry)
{
    const badges = [];
    if (entry.isGroup)
    {
        badges.push(El(tags.badge, classes.badge, labelsModal.groupBadge));
        badges.at(-1).title = words('groupTip');
    }
    if (entry.isMoved)
    {
        badges.push(El(tags.badge, classes.badge, labelsModal.movedBadge));
        badges.at(-1).title = words('movedTip');
    }
    return badges;
}

function buildRow({ entry, depth }, tree, view, drawn)
{
    const row = El(tags.row, classes.row);
    row.dataset.key = entry.key;
    row.style.paddingLeft = Pixels(depth * labelsModal.indentPx);
    row.classList.toggle(classes.dim, !drawn.has(entry.key));
    const below = DescendantKeys(tree, entry.key).length;
    row.append(
        caretFor(entry, tree, view),
        checkFor(entry),
        El(tags.code, classes.code, entry.code),
        El(tags.name, classes.name, entry.name),
        ...badgesFor(entry),
        El(tags.count, classes.count, below > 0
            ? String(below)
            : ''),
        onlyButton(entry, tree),
    );
    row.title = entry.key;
    bindDrag(row, entry, view);
    bindDrop(row, entry.key, view);
    row.addEventListener(labelsModal.context, (event) =>
    {
        event.preventDefault();
        ShowMenu(row, LabelMenuEntries(entry, view));
    });
    return row;
}

/** The row that takes a drop to the top level. */
export function TopLevelDrop(view)
{
    const row = El(tags.row, classes.dropRow, words('topLevelDrop'));
    bindDrop(row, TOP_LEVEL, view);
    return row;
}

/** Fills view.list with the rows the search and the open carets show now. */
export function RenderLabelTree(view, drawn)
{
    const tree = CurrentTree();
    const rows = shownEntries(tree, view);
    const keepScroll = view.list.scrollTop;
    view.list.replaceChildren(...rows.map((row) => buildRow(row, tree, view, drawn)));
    if (rows.length === 0)
    {
        view.list.append(El(tags.empty, classes.empty, words('empty')));
    }
    view.list.scrollTop = keepScroll;
}
