// Binds a button to a menu whose rows can be off for a reason (no server, no selection): such a
// row carries stateTip, has no run, and shows that reason instead of the kit's "not wired" tip.
import kit from '../config/kit.json' with { type: 'json' };
import { KitFrame } from '../kit/kitHost.js';
import {
    AnchorMenu,
    CloseMenu,
    OpenMenuAnchor,
    ShowMenu,
} from '../kit/menu.js';
import { DomEvent } from '../../kit/dom.js';

const { menu } = kit;

function openMenuNode()
{
    const frame = KitFrame();
    return [...frame.children].filter((node) => node.classList.contains(menu.classes.menu)).at(-1);
}

function showStateTips(entries)
{
    const menuNode = openMenuNode();
    if (!menuNode)
    {
        return;
    }
    entries.forEach((entry, index) =>
    {
        if (entry.stateTip !== undefined)
        {
            menuNode.children[index].title = entry.stateTip;
        }
    });
}

/** Opens a menu and gives its state-off rows their own tips. */
export function ShowStateMenu(anchor, entries, alignRight)
{
    ShowMenu(anchor, entries, alignRight);
    showStateTips(entries);
}

/** Makes a button open (and close) a menu that is built each time it opens. */
export function BindStateMenu(button, buildEntries, alignRight)
{
    button.dataset[menu.anchorDataKey] = menu.anchorDataValue;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        if (OpenMenuAnchor() === button)
        {
            CloseMenu();
            return;
        }
        ShowStateMenu(button, buildEntries(), alignRight);
        AnchorMenu(button);
    });
}
