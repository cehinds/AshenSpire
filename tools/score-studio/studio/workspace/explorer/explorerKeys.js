// The explorer's keys: what F2, Delete, Enter and the menu key do to the row that has the focus.
// The key table (config/keys.json, scope explorer) decides the keys; this runs them.
import actions from '../config/explorerActions.json' with { type: 'json' };
import keyTable from '../config/keys.json' with { type: 'json' };
import { ExplorerRunners } from './explorerCommands.js';
import { IsKeyTaken } from './explorerMenuModel.js';
import { OpenExplorerMenu } from './explorerMenu.js';
import {
    ExplorerHooks,
    FocusedExplorerNode,
    FocusedExplorerRow,
} from './explorerView.js';

const MENU_ACTION = 'menu';
const NOT_DONE = false;
const DONE = true;

function isTaken(entryId, ran)
{
    const inExplorer = Boolean(document.activeElement?.closest?.(keyTable.explorerViewSelector));
    return IsKeyTaken(entryId, ran, inExplorer)
        ? DONE
        : NOT_DONE;
}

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
        return isTaken(actionId, false);
    }
    if (actionId === MENU_ACTION)
    {
        const row = FocusedExplorerRow();
        OpenExplorerMenu(node, rowPoint(row), ExplorerHooks, row);
        return DONE;
    }
    const run = ExplorerRunners(node, { ...ExplorerHooks, row: FocusedExplorerRow() })[actionId];
    run?.();
    return isTaken(actionId, Boolean(run));
}

/** Action id to function for the key table's explorer actions. */
export const ExplorerKeyActions = Object.freeze(Object.fromEntries(
    Object.entries(actions.keyActions)
        .filter(([id]) => !id.startsWith('$'))
        .map(([id, entryId]) => [id, () => RunExplorerKey(entryId)]),
));
