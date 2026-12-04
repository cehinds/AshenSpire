// The Window menu's Layouts list, filled while the dock is on: one radio item per built-in and
// saved layout (a star on the current one when it was changed), then the layout commands.
import workspace from './dockWorkspace.json' with { type: 'json' };

const DOM = workspace.dom;
const { classes: CLASSES, events: EVENTS } = DOM;
const WINDOW_MENU = workspace.windowMenu;
const LAYOUT_MENU = workspace.layoutMenu;
const TEXT = 'dock.layouts';

function menuButton(className)
{
    const item = document.createElement(WINDOW_MENU.itemTag);
    item.type = WINDOW_MENU.itemType;
    item.className = [WINDOW_MENU.itemClass, className].join(' ');
    return item;
}

function layoutItem(entry, manager, text)
{
    const item = menuButton(CLASSES.layoutItem);
    item.setAttribute('role', LAYOUT_MENU.radioRole);
    item.setAttribute(LAYOUT_MENU.layoutAttribute, entry.name);
    item.setAttribute(WINDOW_MENU.checkedAttribute, String(entry.isCurrent));
    item.classList.toggle(CLASSES.checked, entry.isCurrent);
    item.textContent = entry.isModified
        ? text(`${TEXT}.modifiedName`, { name: entry.name })
        : entry.name;
    if (entry.number)
    {
        item.title = text(`${TEXT}.shortcutHint`, { number: entry.number });
    }
    item.addEventListener(EVENTS.click, () => manager.Apply(entry.name));
    return item;
}

function commandItem(command, state, manager, text)
{
    const enabled = {
        save: true,
        rename: state.canRename,
        delete: state.canDelete,
        reset: state.canReset,
        resetAll: true,
    };
    const item = menuButton(CLASSES.layoutCommand);
    item.setAttribute('role', WINDOW_MENU.role);
    item.setAttribute(LAYOUT_MENU.commandAttribute, command);
    item.textContent = text(`${TEXT}.commands.${command}`);
    item.disabled = !enabled[command];
    const run = {
        save: () => manager.SaveCurrent(),
        rename: () => manager.Rename(),
        delete: () => manager.Delete(),
        reset: () => manager.Reset(),
        resetAll: () => manager.ResetAll(),
    };
    item.addEventListener(EVENTS.click, () => run[command]());
    return item;
}

/** Fills the Layouts host while the dock is on. Returns { Refresh, Clear }. */
export function CreateLayoutsList({ manager, text })
{
    const mount = document.querySelector(LAYOUT_MENU.hostSelector);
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
    heading.textContent = text(`${TEXT}.heading`);
    const refresh = () =>
    {
        const state = manager.MenuState();
        mount.replaceChildren(
            document.createElement(WINDOW_MENU.separatorTag),
            heading,
            ...state.layouts.map((entry) => layoutItem(entry, manager, text)),
            document.createElement(WINDOW_MENU.separatorTag),
            ...LAYOUT_MENU.commands.map((command) => commandItem(command, state, manager, text)),
        );
        mount.hidden = false;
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
