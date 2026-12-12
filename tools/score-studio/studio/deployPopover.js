// One floating menu for the Deploy & Lists pane (the deploy split caret, the Filter button, a
// row's mode picker and its ⋮). It opens on the page, below its button, so no row clips it.
import popoverConfig from './deployPopover.json' with { type: 'json' };
import menuConfig from './kit/vsMenu.json' with { type: 'json' };
import { Render } from '../dialogKit.js';
import { OpenAnchoredSurface, SurfaceKinds } from './kit/floatingSurface.js';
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
    const release = OpenAnchoredSurface(anchor, menu, {
        variant: SurfaceKinds.menu,
        alignRight,
        gap: popoverConfig.anchorGap,
        margin: popoverConfig.edgeGap,
        close,
    });
    const onKeyDown = (event) =>
    {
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
        release();
        menu.remove();
        anchor.classList.remove(Classes.open);
        anchor.setAttribute(Attribute.ariaExpanded, Values.false);
        document.removeEventListener(DomEvent.KeyDown, onKeyDown, true);
        onClose?.();
    }
    document.addEventListener(DomEvent.KeyDown, onKeyDown, true);
    openPopover = {
        menu,
        close,
    };
    stepFocus(menu, NEXT);
    return { close };
}
