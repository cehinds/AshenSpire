// Drag rows by a grip to reorder them in their list, or move them between lists the caller
// accepts, with Alt+Up and Alt+Down on the grip as the keyboard way. A drop mark shows where the
// row lands. Presses on a row's own controls never start a drag, because only the grip drags.
// The caller owns the data: it gets onMove({ fromList, fromIndex, toList, toIndex, onto }) and
// redraws; accepts(...) refuses a drop before any mark is shown.
import config from './dragList.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
} from './dom.js';

const CLS = config.classes;
const FIRST = 0;
const NONE = 0;
const STEP = 1;

/** A new grip element; label is its accessible name. */
export function MakeDragGrip(doc, label)
{
    const grip = doc.createElement(config.grip.tag);
    grip.className = CLS.grip;
    grip.tabIndex = config.grip.tabIndex;
    grip.draggable = true;
    grip.setAttribute(DomAttr.role, config.grip.role);
    grip.setAttribute(DomAttr.ariaLabel, label);
    grip.title = label;
    grip.textContent = config.grip.glyph;
    return grip;
}

function itemsOf(list, itemSelector)
{
    return [...list.children].filter(child => child.matches(itemSelector));
}

function clearMarks(root)
{
    root.querySelectorAll(`.${CLS.before}, .${CLS.after}, .${CLS.onto}`)
        .forEach(node => node.classList.remove(CLS.before, CLS.after, CLS.onto));
}

function slotOf(list, item, after, itemSelector)
{
    return itemsOf(list, itemSelector).indexOf(item) + (after ? STEP : NONE);
}

/**
 * Wires drag and drop for every list under root. Options: listSelector, itemSelector, onMove,
 * accepts({ fromList, toList, fromItem, onto }), allowOnto(fromItem, overItem) for the right-half
 * nest drop, onIndent(grip, outdent) for Tab and Shift+Tab on a grip.
 */
export function WireDragList({
    root,
    listSelector,
    itemSelector,
    onMove,
    accepts = () => true,
    allowOnto = () => false,
    onIndent = null,
})
{
    let current = null;

    const targetFor = event =>
    {
        const over = event.target.closest?.(itemSelector);
        if (over && root.contains(over) && current && !current.item.contains(over))
        {
            return overTarget(over, event);
        }
        const list = event.target.closest?.(listSelector);
        return list && current && !current.item.contains(list)
            ? {
                list,
                over: null,
                slot: itemsOf(list, itemSelector).length,
                onto: false,
                after: true,
            }
            : null;
    };

    const overTarget = (over, event) =>
    {
        const box = over.getBoundingClientRect();
        const rise = (event.clientY - box.top) / box.height;
        const isRight = event.clientX > box.left + box.width * config.ontoZone.half;
        const isMiddle = rise > config.ontoZone.from && rise < config.ontoZone.to;
        const onto = isRight && isMiddle && allowOnto(current.item, over);
        const after = rise > config.ontoZone.half && !onto;
        return {
            list: over.parentElement,
            over,
            slot: slotOf(over.parentElement, over, after, itemSelector),
            onto,
            after,
        };
    };

    const resolved = event =>
    {
        const target = targetFor(event);
        const ok = target
            && accepts({
                fromList: current.list,
                toList: target.list,
                fromItem: current.item,
                onto: target.onto,
                overItem: target.over,
            });
        return ok
            ? target
            : null;
    };

    const finalIndex = target =>
    {
        const isSame = target.list === current.list;
        return isSame && current.index < target.slot
            ? target.slot - STEP
            : target.slot;
    };

    root.addEventListener(DomEvent.DragStart, event =>
    {
        const grip = event.target.closest?.(`.${CLS.grip}`);
        const item = grip?.closest(itemSelector);
        if (!item || !root.contains(item))
        {
            return;
        }
        const list = item.parentElement;
        current = {
            item,
            list,
            index: itemsOf(list, itemSelector).indexOf(item),
        };
        event.dataTransfer.setData(config.dragType, String(current.index));
        event.dataTransfer.effectAllowed = config.dragEffect;
        event.dataTransfer.setDragImage?.(item, FIRST, FIRST);
        item.classList.add(CLS.dragging);
    });

    root.addEventListener(DomEvent.DragOver, event =>
    {
        const target = current && resolved(event);
        clearMarks(root);
        if (!target)
        {
            return;
        }
        event.preventDefault();
        const marked = target.over ?? target.list;
        const markClass = target.after
            ? CLS.after
            : CLS.before;
        marked.classList.add(target.onto
            ? CLS.onto
            : markClass);
    });

    root.addEventListener(DomEvent.Drop, event =>
    {
        const target = current && resolved(event);
        clearMarks(root);
        if (!target)
        {
            return;
        }
        event.preventDefault();
        const move = {
            fromList: current.list,
            fromIndex: current.index,
            toList: target.list,
            toIndex: finalIndex(target),
            onto: target.onto,
            overItem: target.over,
        };
        const isNoop = !move.onto && move.toList === move.fromList
            && move.toIndex === move.fromIndex;
        current = null;
        if (!isNoop)
        {
            onMove(move);
        }
    });

    root.addEventListener(DomEvent.DragEnd, () =>
    {
        current?.item.classList.remove(CLS.dragging);
        current = null;
        clearMarks(root);
    });

    root.addEventListener(DomEvent.KeyDown, event =>
    {
        const grip = event.target.closest?.(`.${CLS.grip}`);
        const item = grip?.closest(itemSelector);
        if (!item)
        {
            return;
        }
        if (event.key === config.moveKeys.indent && onIndent)
        {
            event.preventDefault();
            onIndent(grip, event.shiftKey);
            return;
        }
        const direction = event.altKey
            ? {
                [config.moveKeys.up]: -STEP,
                [config.moveKeys.down]: STEP,
            }[event.key]
            : null;
        if (!direction)
        {
            return;
        }
        event.preventDefault();
        const list = item.parentElement;
        const items = itemsOf(list, itemSelector);
        const fromIndex = items.indexOf(item);
        const toIndex = fromIndex + direction;
        if (toIndex < NONE || toIndex >= items.length)
        {
            return;
        }
        onMove({
            fromList: list,
            fromIndex,
            toList: list,
            toIndex,
            onto: false,
            overItem: items[toIndex],
        });
    });

    return { clear: () => clearMarks(root) };
}
