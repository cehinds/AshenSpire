// The explorer's keys: what F2, Delete, Enter and the menu key do to the row that has the focus.
// The key table (config/keys.json, scope explorer) decides the keys; this runs them.
import { ExplorerRunners } from './explorerCommands.js';
import { OpenExplorerMenu } from './explorerMenu.js';
import {
    ExplorerHooks,
    FocusedExplorerNode,
    FocusedExplorerRow,
} from './explorerView.js';

const MENU_ACTION = 'menu';
const NOT_DONE = false;
const DONE = true;

function rowPoint(row)
{
    const box = row.getBoundingClientRect();
    return {
        clientX: box.left + box.width / 2,
        clientY: box.bottom,
    };
}

/** Runs the entry (or the menu) on the focused row; false when no row has the focus. */
export function RunExplorerKey(actionId)
{
    const node = FocusedExplorerNode();
    if (!node)
    {
        return NOT_DONE;
    }
    if (actionId === MENU_ACTION)
    {
        OpenExplorerMenu(node, rowPoint(FocusedExplorerRow()), ExplorerHooks);
        return DONE;
    }
    const run = ExplorerRunners(node, ExplorerHooks)[actionId];
    if (!run)
    {
        return NOT_DONE;
    }
    run();
    return DONE;
}
