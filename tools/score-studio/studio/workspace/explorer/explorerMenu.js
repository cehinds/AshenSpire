// Opens the Solution Explorer's menus in the workspace's one menu: the right-click menu of a row
// and the menu of the New button. The model says what each entry is; the commands run it.
import kit from '../config/kit.json' with { type: 'json' };
import actions from '../config/explorerActions.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { AnchorMenu, ShowMenu } from '../kit/menu.js';
import { ExplorerRunners, UnavailableReason } from './explorerCommands.js';
import { ExplorerMenu, NewMenu } from './explorerMenuModel.js';

const TEXT_ROOT = 'workspaceExplorer';
const NO_BOX = 0;

function words(textKey)
{
    return StudioText(`${TEXT_ROOT}.${textKey}`);
}

// A point the menu opens at: a zero-size box where the pointer was.
function pointAnchor(point)
{
    const box = {
        top: point.clientY,
        bottom: point.clientY,
        left: point.clientX,
        right: point.clientX,
        width: NO_BOX,
        height: NO_BOX,
    };
    return {
        id: actions.menuAnchorId,
        textContent: '',
        getAttribute: () => null,
        getBoundingClientRect: () => box,
    };
}

function menuEntry(model, runners)
{
    if (model.separator)
    {
        return kit.menu.separatorEntry;
    }
    const reason = model.reason || UnavailableReason(model.id);
    return {
        label: words(actions.entries[model.id].textKey),
        hint: model.shortcut,
        danger: model.danger,
        run: runners[model.id],
        unavailable: reason || undefined,
    };
}

/**
 * Opens the menu of a row at the point: node is { key } for a folder or { file } for a file.
 * The row owns the menu, so Escape or a pick gives the focus back to it.
 */
export function OpenExplorerMenu(node, point, hooks, row)
{
    const runners = ExplorerRunners(node, { ...hooks, row });
    ShowMenu(
        pointAnchor(point),
        ExplorerMenu(node).map((model) => menuEntry(model, runners)),
        false,
    );
    if (row)
    {
        AnchorMenu(row);
    }
}

/** Opens the New menu under a button: every kind Studio can make a record of. */
export function OpenNewMenu(button, hooks)
{
    const runners = ExplorerRunners({ key: '' }, hooks);
    ShowMenu(
        button,
        NewMenu().map((model) => menuEntry(model, runners)),
        false,
    );
}
