// The dock menu on a pane title or tab: which actions a pane offers, from its family flags, and
// the move each action makes. Pure data, no DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };

const MENU = workspace.dockMenu;
const TARGET_KINDS = workspace.targetKinds;
const NO_ARGUMENTS = {};

/** Menu items for a resolved pane entry: only the actions its flags allow, in order. */
export function DockMenuItems(entry, text)
{
    const items = [];
    for (const name of MENU.order)
    {
        if (name === MENU.separator)
        {
            items.push({ separator: true });
            continue;
        }
        const action = MENU.actions[name];
        if (entry[action.requires])
        {
            items.push({
                id: name,
                label: text(action.labelKey),
                action: name,
                args: { paneId: entry.id },
            });
        }
    }
    return tidied(items);
}

// No separator at the ends or doubled, so a pane with few flags never shows a dangling line.
function tidied(items)
{
    const kept = items.filter((item, index) =>
    {
        const previous = items[index - 1];
        return !item.separator || (previous && !previous.separator);
    });
    return kept.at(-1)?.separator
        ? kept.slice(0, -1)
        : kept;
}

/** The menu of a section header: put back when it is torn off, else open as a pane. */
export function SectionMenuItems(isTorn, text)
{
    const name = isTorn
        ? MENU.sectionActions.putBack
        : MENU.sectionActions.tearOff;
    return [
        {
            id: name,
            label: text(MENU.sectionLabels[name]),
            action: name,
        },
    ];
}

/** The layout move an action makes, or null for an action that is not a plain move. */
export function DockActionTarget(actionName, floatRect = NO_ARGUMENTS)
{
    const target = MENU.actions[actionName]?.target;
    if (!target)
    {
        return null;
    }
    return target.kind === TARGET_KINDS.float
        ? { ...target, rect: floatRect }
        : { ...target };
}
