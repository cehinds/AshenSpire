// A small popup menu for a deck tile. Entries are { label, run, danger, checked, children }; a
// parent entry opens its children inline under it, so the menu works on a phone too.
import menuTable from './deckTileMenu.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from './studio/kit/dom.js';

const {
    classes,
    role,
} = menuTable;
const GAP_PX = 2;
const EDGE_PX = 4;
let openPopup = null;
let stopWatching = null;

function button(documentRef, label, className)
{
    const node = documentRef.createElement(DomTag.Button);
    node.type = InputType.button;
    node.className = className;
    node.setAttribute(DomAttr.role, role.item);
    node.textContent = label;
    return node;
}

function entryLabel(entry)
{
    if (entry.children)
    {
        return `${entry.label} ${menuTable.submenuMark}`;
    }
    return entry.checked
        ? `${menuTable.checkedMark} ${entry.label}`
        : entry.label;
}

function renderEntry(documentRef, entry, close)
{
    const item = button(
        documentRef,
        entryLabel(entry),
        classes.item,
    );
    item.classList.toggle(classes.danger, Boolean(entry.danger));
    item.classList.toggle(classes.checked, Boolean(entry.checked));
    if (!entry.children)
    {
        item.addEventListener(DomEvent.Click, () =>
        {
            close();
            entry.run();
        });
        return [item];
    }
    const sub = documentRef.createElement(DomTag.Div);
    sub.className = classes.sub;
    sub.hidden = true;
    sub.append(...entry.children.map(child => renderEntry(documentRef, child, close)).flat());
    item.setAttribute(DomAttr.ariaExpanded, String(false));
    item.addEventListener(DomEvent.Click, () =>
    {
        sub.hidden = !sub.hidden;
        item.setAttribute(DomAttr.ariaExpanded, String(!sub.hidden));
        item.classList.toggle(classes.expanded, !sub.hidden);
    });
    return [item, sub];
}

function place(popup, anchor)
{
    const box = anchor.getBoundingClientRect();
    const view = popup.ownerDocument.defaultView;
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    const left = Math.max(EDGE_PX, Math.min(box.right - width, view.innerWidth - width - EDGE_PX));
    const below = box.bottom + GAP_PX;
    const top = below + height > view.innerHeight
        ? Math.max(EDGE_PX, box.top - height - GAP_PX)
        : below;
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
}

function moveFocus(popup, step)
{
    const items = [...popup.querySelectorAll(`.${classes.item}`)].filter(node => node.offsetParent);
    const index = items.indexOf(popup.ownerDocument.activeElement);
    const next = (index + step + items.length) % items.length;
    items[next]?.focus();
}

/** Closes the menu that is open, if any. */
export function CloseDeckTileMenu()
{
    openPopup?.remove();
    openPopup = null;
    stopWatching?.();
    stopWatching = null;
}

/** Opens the menu under `anchor`; a click outside, Escape or a pick closes it. */
export function OpenDeckTileMenu(documentRef, anchor, entries)
{
    CloseDeckTileMenu();
    const popup = documentRef.createElement(DomTag.Div);
    popup.className = classes.popup;
    popup.setAttribute(DomAttr.role, role.menu);
    const nodes = entries.map(entry => renderEntry(documentRef, entry, CloseDeckTileMenu));
    popup.append(...nodes.flat());
    documentRef.body.append(popup);
    place(popup, anchor);
    popup.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Escape)
        {
            CloseDeckTileMenu();
            anchor.focus();
        }
        if (event.key === KeyName.ArrowDown || event.key === KeyName.ArrowUp)
        {
            event.preventDefault();
            moveFocus(
                popup,
                event.key === KeyName.ArrowDown
                    ? 1
                    : -1,
            );
        }
    });
    const closeOutside = (event) =>
    {
        if (!popup.contains(event.target) && !anchor.contains(event.target))
        {
            CloseDeckTileMenu();
        }
    };
    documentRef.addEventListener(DomEvent.PointerDown, closeOutside, true);
    stopWatching = () => documentRef.removeEventListener(DomEvent.PointerDown, closeOutside, true);
    popup.querySelector(`.${classes.item}`)?.focus();
    openPopup = popup;
    return popup;
}
