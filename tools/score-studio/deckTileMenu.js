// A small popup menu for a deck tile. Entries are { label, run, danger, checked, children }; a
// parent entry opens its children inline under it, so the menu works on a phone too.
import menuTable from './deckTileMenu.json' with { type: 'json' };

const {
    classes,
    role,
} = menuTable;
const ElementTag = Object.freeze({
    div: 'div',
    button: 'button',
});
const DomEvent = Object.freeze({
    click: 'click',
    keydown: 'keydown',
    pointerdown: 'pointerdown',
});
const Key = Object.freeze({
    escape: 'Escape',
    down: 'ArrowDown',
    up: 'ArrowUp',
});
const ROLE_ATTRIBUTE = 'role';
const ARIA_EXPANDED = 'aria-expanded';
const GAP_PX = 2;
const EDGE_PX = 4;
let openPopup = null;
let stopWatching = null;

function button(documentRef, label, className)
{
    const node = documentRef.createElement(ElementTag.button);
    node.type = ElementTag.button;
    node.className = className;
    node.setAttribute(ROLE_ATTRIBUTE, role.item);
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
        item.addEventListener(DomEvent.click, () =>
        {
            close();
            entry.run();
        });
        return [item];
    }
    const sub = documentRef.createElement(ElementTag.div);
    sub.className = classes.sub;
    sub.hidden = true;
    sub.append(...entry.children.map(child => renderEntry(documentRef, child, close)).flat());
    item.setAttribute(ARIA_EXPANDED, String(false));
    item.addEventListener(DomEvent.click, () =>
    {
        sub.hidden = !sub.hidden;
        item.setAttribute(ARIA_EXPANDED, String(!sub.hidden));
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
    const popup = documentRef.createElement(ElementTag.div);
    popup.className = classes.popup;
    popup.setAttribute(ROLE_ATTRIBUTE, role.menu);
    const nodes = entries.map(entry => renderEntry(documentRef, entry, CloseDeckTileMenu));
    popup.append(...nodes.flat());
    documentRef.body.append(popup);
    place(popup, anchor);
    popup.addEventListener(DomEvent.keydown, (event) =>
    {
        if (event.key === Key.escape)
        {
            CloseDeckTileMenu();
            anchor.focus();
        }
        if (event.key === Key.down || event.key === Key.up)
        {
            event.preventDefault();
            moveFocus(
                popup,
                event.key === Key.down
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
    documentRef.addEventListener(DomEvent.pointerdown, closeOutside, true);
    stopWatching = () => documentRef.removeEventListener(DomEvent.pointerdown, closeOutside, true);
    popup.querySelector(`.${classes.item}`)?.focus();
    openPopup = popup;
    return popup;
}
