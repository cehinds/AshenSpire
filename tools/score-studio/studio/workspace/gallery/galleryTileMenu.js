// The tile menu: Studio's own tile actions (kit/tileActions.js) in the workspace's menu. The tile's
// three-dot button and a right-click open it; Edit brings the selected object into Properties.
import { BatchLabel, EditSelection } from '../inspector/batchCards.js';
import quick from '../quickControls/config.json' with { type: 'json' };
import gallery from '../config/galleryConfig.js';
import kit from '../config/kit.json' with { type: 'json' };
import { RunTileAction, TileMenuItems } from '../../kit/tileActions.js';
import { SelectionOf } from '../../gallerySelection.js';
import { AnchorMenu, OpenMenuAnchor, ShowMenu } from '../kit/menu.js';
import surface from '../documents/documents.json' with { type: 'json' };
import { PanelSession } from '../instances/storage.js';
import {
    EditEntry,
    EditEntryTab,
    SelectEntry,
    OpenEntryCopy,
    ShowEntryReferences,
} from './galleryActions.js';
import { OpenSheet } from './spreadsheet.js';
import { Gesture } from '../keys/gestures.js';
import { MarkRange, NavigateTiles, RangeStart, ToggleTile } from './navigation.js';
import input from '../config/galleryInput.json' with { type: 'json' };
import { DomEvent, KeyName } from '../../kit/dom.js';

const { tileMenu, selectors } = gallery;
const EDIT_ACTION = 'edit';
const DELETE_ACTION = 'delete';
const entriesByTile = new WeakMap();
const NO_BOX = 0;

/** Remembers which row a tile draws, so a right-click on it knows what to open. */
export function RememberTileEntry(tile, entry)
{
    entriesByTile.set(tile, entry);
    bindInput(tile, entry);
    if (renameable(entry))
    {
        tile.addEventListener(DomEvent.KeyDown, event =>
        {
            if (event.target === tile && event.key === quick.rename.key)
            {
                event.preventDefault();
                event.stopPropagation();
                renameTile(tile, entry);
            }
        });
    }
}

function renameable(entry)
{
    return !entry.builtin || quick.rename.builtins.includes(entry.kind);
}

async function renameTile(tile, entry)
{
    const { RenameInline } = await import('../explorer/explorerCommands.js');
    RenameInline(tile, entry);
}

// Other actions may use the multi-selection. Edit always targets the clicked object.
function menuRun(item, entry, tile)
{
    if (tileMenu.unwired.includes(item.id))
    {
        return undefined;
    }
    if (item.id === DELETE_ACTION && entry.builtin)
    {
        return undefined;
    }
    if (item.id === EDIT_ACTION)
    {
        return () => EditEntry(entry);
    }
    return () => RunTileAction(item.id, tilePayload(entry, tile));
}

function tilePayload(entry, tile)
{
    const chosen = SelectionOf(entry.kind).selectedIds();
    const ids = chosen.length > 1 && chosen.includes(entry.id)
        ? chosen
        : [entry.id];
    return {
        kind: entry.kind,
        id: entry.id,
        ids,
        tile,
    };
}

function menuEntry(item, entry, tile)
{
    return {
        icon: tileMenu.icons[item.id] || tileMenu.defaultIcon,
        label: item.activeLabel && entry.active
            ? item.activeLabel
            : item.label,
        hint: item.shortcut,
        danger: item.danger,
        run: menuRun(item, entry, tile),
    };
}

function navigationEntries(entry, tile)
{
    const { references, fork, edit } = gallery.gesture;
    const actions = [{ label: references, run: () => ShowEntryReferences(entry, tile) }];
    if (!PanelSession)
    {
        actions.unshift({ label: fork, run: () => OpenEntryCopy(entry) });
    }
    if (surface.editableKinds.includes(entry.kind))
    {
        actions.unshift({ label: edit, run: () => EditEntryTab(entry) });
    }
    return [kit.menu.separatorEntry, ...actions];
}

/**
 * The workspace menu entries for a row: Studio's tile actions for its kind, in their order,
 * without the actions whose ids are in hiddenIds.
 */
export function TileMenuEntries(
    entry,
    tile,
    hiddenIds = [],
)
{
    const entries = TileMenuItems(entry.kind)
        .filter(item => !hiddenIds.includes(item.id))
        .map(item =>
            item.separator
                ? kit.menu.separatorEntry
                : menuEntry(
                    item,
                    entry,
                    tile,
                )
        );
    if (tile && renameable(entry))
    {
        const action = {
            label: quick.rename.title,
            icon: quick.rename.icon,
            hint: quick.rename.key,
            run: () => renameTile(tile, entry),
        };
        entries.splice(
            1,
            0,
            action,
        );
    }
    if (tile)
    {
        entries.push(...navigationEntries(entry, tile));
    }
    addBulkActions(
        entries,
        entry,
        tile,
    );
    return entries;
}

function addBulkActions(
    entries,
    entry,
    tile,
)
{
    if (tile && Object.hasOwn(input.sheetWords.types, entry.kind))
    {
        entries.splice(
            1,
            0,
            {
                label: input.sheet.label,
                icon: input.sheet.icon,
                run: () => OpenSheet(tile),
            },
        );
    }
    const label = tile && BatchLabel(entry.kind);
    if (label && SelectionOf(entry.kind).isSelected(entry.id))
    {
        entries.splice(
            1,
            0,
            { label, run: () => EditSelection(entry.kind) },
        );
    }
}

// A point the menu opens at: a zero-size box where the pointer was.
function pointAnchor(event)
{
    return {
        id: tileMenu.anchorId,
        textContent: '',
        getAttribute: () => null,
        getBoundingClientRect: () => ({
            top: event.clientY,
            bottom: event.clientY,
            left: event.clientX,
            right: event.clientX,
            width: NO_BOX,
            height: NO_BOX,
        }),
    };
}

function showActions(
    tile,
    entry,
    anchor = tile,
)
{
    ShowMenu(anchor, TileMenuEntries(entry, tile));
    AnchorMenu(tile);
}

const pointerActions = {
    [input.action.toggle]: tile => ToggleTile(tile),
    [input.action.range]: tile => MarkRange(tile),
    [input.action.copy]: (tile, entry) => OpenEntryCopy(entry),
    [input.action.references]: (tile, entry) => ShowEntryReferences(entry, tile),
    [input.action.edit]: (tile, entry) => EditEntryTab(entry),
    [input.action.select]: (tile, entry) =>
    {
        RangeStart(tile);
        SelectEntry(entry);
    },
};

function runPointer(
    event,
    tile,
    entry,
)
{
    const action = Gesture(event);
    if (action === input.action.menu)
    {
        showActions(
            tile,
            entry,
            event.type === DomEvent.ContextMenu
                ? pointAnchor(event)
                : tile,
        );
        return;
    }
    pointerActions[action]?.(tile, entry);
}

function handleKey(
    event,
    tile,
    entry,
)
{
    if (OpenMenuAnchor() === tile)
    {
        return;
    }
    if (event.target !== tile || event.defaultPrevented || event.altKey || event.isComposing)
    {
        return;
    }
    if (event.key === KeyName.Space)
    {
        ToggleTile(tile);
    }
    else if (event.key === KeyName.Enter)
    {
        RangeStart(tile);
        (event.shiftKey
            ? EditEntryTab
            : EditEntry)(entry);
    }
    else if ((event.shiftKey && event.key === input.contextKey) || event.key === input.menuKey)
    {
        showActions(tile, entry);
    }
    else if (!NavigateTiles(event, tile))
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
}

function bindInput(tile, entry)
{
    const inside = event => !event.target.closest(selectors.tileControls);
    const middle = event => event.button === gallery.gesture.middle && inside(event);
    tile.addEventListener(DomEvent.MouseDown, event =>
    {
        if (middle(event))
        {
            event.preventDefault();
        }
    });
    const types = [
        DomEvent.Click,
        DomEvent.AuxClick,
        DomEvent.DoubleClick,
    ];
    for (const type of types)
    {
        tile.addEventListener(type, event =>
        {
            if (
                type === DomEvent.AuxClick
                    ? middle(event)
                    : inside(event)
            )
            {
                event.preventDefault();
                runPointer(
                    event,
                    tile,
                    entry,
                );
            }
        });
    }
    tile.addEventListener(DomEvent.KeyDown, event =>
        handleKey(
            event,
            tile,
            entry,
        ));
}

function onContextMenu(event)
{
    const tile = event.target.closest?.(selectors.workspaceTile);
    const entry = tile && entriesByTile.get(tile);
    if (!entry)
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    runPointer(
        event,
        tile,
        entry,
    );
}

/** Opens the workspace menu on a right-click of a gallery tile, ahead of Studio's own menu. */
export function InstallTileContextMenu()
{
    window.addEventListener(DomEvent.ContextMenu, onContextMenu, true);
}
