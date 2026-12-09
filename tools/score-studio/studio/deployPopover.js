// One floating menu for the Deploy & Lists pane (the deploy split caret, the Filter button, a
// row's mode picker and its ⋮). It opens on the page, below its button, so no row clips it.
import popoverConfig from './deployPopover.json' with { type: 'json' };
import menuConfig from './kit/vsMenu.json' with { type: 'json' };
import { Render } from '../dialogKit.js';
import { DomEvent } from './kit/dom.js';

const {
    attributes: Attribute,
    classes: Classes,
    keys: Keys,
    values: Values,
} = popoverConfig;
const NEXT = 1;
const PREVIOUS = -1;

let openPopover = null;

function stepFocus(menu, direction)
{
    const focusable = [...menu.querySelectorAll(menuConfig.focusSelector)];
    if (!focusable.length)
    {
        return;
    }
    const index = focusable.indexOf(document.activeElement);
    focusable[(index + direction + focusable.length) % focusable.length].focus();
}

function placeBelow(menu, anchor, alignRight)
{
    const box = anchor.getBoundingClientRect();
    const menuBox = menu.getBoundingClientRect();
    const rawLeft = alignRight
        ? box.right - menuBox.width
        : box.left;
    const maxLeft = window.innerWidth - menuBox.width - popoverConfig.edgeGap;
    const maxTop = window.innerHeight - menuBox.height - popoverConfig.edgeGap;
    const rawTop = box.bottom + popoverConfig.anchorGap;
    menu.style.left = `${Math.max(popoverConfig.edgeGap, Math.min(rawLeft, maxLeft))}px`;
    menu.style.top = `${Math.max(popoverConfig.edgeGap, Math.min(rawTop, maxTop))}px`;
}

/** Closes the open popover, if any. */
export function CloseDeployPopover()
{
    openPopover?.close();
}

/**
 * Opens a menu of `entries` (the vsMenuParts nodes) under `anchor`; one popover is open at a time.
 * `build()` runs on every open, so the entries always show the current state. `onClose` runs once.
 */
export function OpenDeployPopover(anchor, build, {
    alignRight = false,
    onClose = null,
} = {})
{
    CloseDeployPopover();
    const menu = Render({
        tag: popoverConfig.tag,
        className: [
            menuConfig.classes.menu,
            Classes.popover,
        ].join(Values.classSeparator),
    });
    menu.setAttribute(Attribute.role, menuConfig.roles.menu);
    const refill = () => menu.replaceChildren(...build(refill));
    refill();
    anchor.classList.add(Classes.open);
    anchor.setAttribute(Attribute.ariaExpanded, Values.true);
    document.body.append(menu);
    placeBelow(menu, anchor, alignRight);
    const onPointerDown = (event) =>
    {
        if (!menu.contains(event.target) && !anchor.contains(event.target))
        {
            close();
        }
    };
    const onKeyDown = (event) =>
    {
        if (event.key === Keys.escape)
        {
            event.stopPropagation();
            close();
            anchor.focus();
        }
        if (event.key === Keys.arrowDown || event.key === Keys.arrowUp)
        {
            event.preventDefault();
            stepFocus(menu, event.key === Keys.arrowDown
                ? NEXT
                : PREVIOUS);
        }
    };
    function close()
    {
        if (openPopover?.menu !== menu)
        {
            return;
        }
        openPopover = null;
        menu.remove();
        anchor.classList.remove(Classes.open);
        anchor.setAttribute(Attribute.ariaExpanded, Values.false);
        document.removeEventListener(DomEvent.PointerDown, onPointerDown, true);
        document.removeEventListener(DomEvent.KeyDown, onKeyDown, true);
        window.removeEventListener(DomEvent.Resize, close);
        onClose?.();
    }
    document.addEventListener(DomEvent.PointerDown, onPointerDown, true);
    document.addEventListener(DomEvent.KeyDown, onKeyDown, true);
    window.addEventListener(DomEvent.Resize, close);
    openPopover = {
        menu,
        close,
    };
    stepFocus(menu, NEXT);
    return { close };
}
