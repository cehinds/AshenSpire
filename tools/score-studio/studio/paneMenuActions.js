// The strip's actions as items of the card options menu, so the hidden icon row loses nothing.
import paneTable from './paneActions.json' with { type: 'json' };
import {
    PaneMenuItems,
    PaneStripRows,
} from './paneActionModel.js';
import {
    LivePaneFacts,
    RunPaneAction,
} from './paneActionHandlers.js';

const MENU_KIND = 'menu';

function runnable(item)
{
    return {
        label: item.label,
        enabled: item.enabled,
        hint: item.hint,
        run: () => RunPaneAction(item.action, item.args),
    };
}

function menuItems(item)
{
    if (item.separator)
    {
        return [{ separator: true }];
    }
    if (item.heading)
    {
        return [{ heading: item.heading }];
    }
    return [runnable(item)];
}

function rowItems(row, facts)
{
    if (row.kind !== MENU_KIND)
    {
        return [runnable({
            label: row.title,
            enabled: row.enabled,
            action: row.action,
            args: {},
        })];
    }
    return [
        { heading: row.title },
        ...PaneMenuItems(paneTable, row.menu, facts).flatMap(menuItems),
    ];
}

/** The mirrored strip actions for the active card, ready for the card options menu. */
export function PaneMenuActions()
{
    const facts = LivePaneFacts();
    const wanted = new Set(paneTable.cardMenuMirror.ids);
    const rows = PaneStripRows(paneTable, facts).filter(row => wanted.has(row.id));
    return rows.flatMap(row => rowItems(row, facts));
}
