// The dock workspace's menus: the right-click dock menu on a pane title, tab or window title
// (through the kit's context menu), double click to float or dock, and the Window menu's Panes
// list that shows and hides every registry pane.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    DockMenuItems,
    SectionMenuItems,
} from './dockMenu.js';
import { ContextMenu } from '../kit/contextMenu.js';

const DOM = workspace.dom;
const { attributes: ATTRIBUTES, events: EVENTS, classes: CLASSES } = DOM;
const SELECTORS = DOM.selectors;
const SIDE_ZONES = workspace.sideZones;
const WINDOW_MENU = workspace.windowMenu;
const AUTO_HIDE_ACTION = workspace.dockMenu.autoHideAction;
const SECTION_PANES = workspace.sectionPanes;

// The title bar or tab under a press; a button on a title bar is not one.
function gripAt(target)
{
    const tab = target.closest(SELECTORS.tab);
    if (tab)
    {
        return tab;
    }
    const bar = target.closest(SELECTORS.floatTitle) ?? target.closest(SELECTORS.head);
    return bar && !target.closest(SELECTORS.headButton)
        ? bar
        : null;
}

function paneIdAt(target)
{
    const grip = gripAt(target);
    return grip?.closest(SELECTORS.paneOwner)?.getAttribute(ATTRIBUTES.pane) || null;
}

function menuItemsFor(paneId, host, text)
{
    const entry = host.panes.get(paneId)?.entry;
    if (!entry)
    {
        return [];
    }
    const isSideZone = SIDE_ZONES.includes(host.actions.ZoneOfPane(paneId));
    return DockMenuItems(entry, text).map((item) => item.action === AUTO_HIDE_ACTION
        ? { ...item, enabled: isSideZone }
        : item);
}

/** The menu of a section header: open it as a pane, or put it back when it is one already. */
export function SectionMenuAt(target, host, text)
{
    const head = target.closest(SELECTORS.sectionHead);
    const section = head?.closest(SECTION_PANES.sectionSelector);
    if (!section)
    {
        return null;
    }
    const sections = host.Sections();
    const paneId = sections.PaneIdOfElement(section);
    const hostInfo = paneId
        ? { paneId }
        : sections.HostOf(section);
    if (!hostInfo)
    {
        return null;
    }
    const [item] = SectionMenuItems(Boolean(paneId), text);
    return {
        items: [{ ...item, args: hostInfo }],
        context: {},
    };
}

/** Wires the dock menu and double click on `root`; returns the function that stops them. */
export function AttachDockMenus({ root, host, text })
{
    const menu = new ContextMenu({
        doc: document,
        resolve: ({ target }) =>
        {
            const sectionMenu = SectionMenuAt(target, host, text);
            if (sectionMenu)
            {
                return sectionMenu;
            }
            const paneId = paneIdAt(target);
            const items = paneId
                ? menuItemsFor(paneId, host, text)
                : [];
            return items.length
                ? { items, context: { paneId } }
                : null;
        },
        run: (action, args) => host.actions.RunMenuAction(action, args),
    });
    const stopMenu = menu.Attach(root);
    const onDoubleClick = (event) =>
    {
        const paneId = paneIdAt(event.target);
        if (paneId && host.panes.get(paneId)?.entry.draggable)
        {
            host.actions.ToggleFloat(paneId);
        }
    };
    root.addEventListener(EVENTS.dblclick, onDoubleClick);
    return () =>
    {
        stopMenu();
        root.removeEventListener(EVENTS.dblclick, onDoubleClick);
    };
}

function windowItem(paneId, host, text)
{
    const item = document.createElement(WINDOW_MENU.itemTag);
    item.type = WINDOW_MENU.itemType;
    item.className = [WINDOW_MENU.itemClass, CLASSES.windowItem].join(' ');
    item.setAttribute(WINDOW_MENU.roleAttribute, WINDOW_MENU.checkedRole);
    item.setAttribute(WINDOW_MENU.paneIdAttribute, paneId);
    item.setAttribute(WINDOW_MENU.checkAttribute, text(WINDOW_MENU.checkText));
    item.textContent = host.panes.get(paneId).Title;
    item.addEventListener(EVENTS.click, () =>
    {
        if (host.layout.IsHidden(paneId))
        {
            host.actions.Reveal(paneId);
            return;
        }
        host.actions.Close(paneId);
    });
    return item;
}

/**
 * Fills the Window menu's Panes list while the dock is on. Returns { Refresh, Clear }: Refresh
 * ticks the panes that are shown, Clear empties and hides the list again.
 */
export function CreateWindowPanesList({ host, text })
{
    const mount = document.querySelector(WINDOW_MENU.hostSelector);
    if (!mount)
    {
        return {
            Refresh()
            {
            },
            Clear()
            {
            },
        };
    }
    const heading = document.createElement(WINDOW_MENU.headingTag);
    heading.className = WINDOW_MENU.headingClass;
    heading.textContent = text(WINDOW_MENU.headingText);
    let items = [];
    const wantedIds = () => [...host.panes.keys()].filter((id) => !host.layout.sectionPanes[id]);
    // The panes in the list change when features come and go; the list is made again then.
    const build = () =>
    {
        items = wantedIds().map((paneId) => windowItem(paneId, host, text));
        mount.replaceChildren(document.createElement(WINDOW_MENU.separatorTag), heading, ...items);
        mount.hidden = false;
    };
    const listedIds = () => items.map((item) => item.getAttribute(WINDOW_MENU.paneIdAttribute));
    build();
    const refresh = () =>
    {
        if (listedIds().join() !== wantedIds().join())
        {
            build();
        }
        for (const item of items)
        {
            const isShown = !host.layout.IsHidden(item.getAttribute(WINDOW_MENU.paneIdAttribute));
            item.classList.toggle(CLASSES.checked, isShown);
            item.setAttribute(WINDOW_MENU.checkedAttribute, String(isShown));
        }
    };
    refresh();
    return {
        Refresh: refresh,
        Clear()
        {
            mount.replaceChildren();
            mount.hidden = true;
        },
    };
}
