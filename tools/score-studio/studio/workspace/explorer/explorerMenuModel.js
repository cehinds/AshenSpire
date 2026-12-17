// The Solution Explorer's right-click menus as data: which entries a folder, a record or a Save
// file gets, and whether each can run. Pure: the view says which entries it has a runner for.
import explorer from '../config/explorerConfig.js';
import actions from '../config/explorerActions.json' with { type: 'json' };
import { LastSegment } from './explorerHierarchy.js';

const { nodeClasses, folderKinds, menus, entries, swallowWithoutRow } = actions;
const SEPARATOR = '-';

/** What a row is, as one of the node classes: a folder node has a key, a file node a file. */
export function NodeClass(node)
{
    if (!node.file)
    {
        return nodeClasses.folder;
    }
    return node.file.kind === explorer.kinds.save || node.file.kind === explorer.kinds.source
        ? nodeClasses.save
        : nodeClasses.record;
}

/**
 * The record kind a folder holds, or undefined for a folder that holds none. A nested folder
 * (a class's loadouts) is named by its kind's folder in its last path part.
 */
export function FolderKind(folderKey)
{
    return folderKinds[LastSegment(folderKey, explorer.paths.separator)];
}

// A New entry shows only on the folder that holds its kind.
function isOffered(id, node)
{
    const creates = entries[id].creates;
    return !creates || creates === FolderKind(node.key);
}

function entryModel(id, reasons)
{
    const reason = reasons[id];
    return {
        id,
        textKey: entries[id].textKey,
        shortcut: entries[id].shortcut,
        danger: Boolean(entries[id].danger),
        enabled: !reason,
        reason: reason || '',
    };
}

// A separator that opens or closes the list, or repeats, is dropped.
function trimSeparators(list)
{
    const kept = list.filter((entry, at) => entry.separator
        ? at > 0 && !list[at - 1].separator
        : true);
    while (kept.at(-1)?.separator)
    {
        kept.pop();
    }
    return kept;
}

/**
 * The menu of a row, in config order: [{ id, textKey, shortcut, danger, enabled, reason } or
 * { separator: true }]. reasons maps an entry id to why it cannot run now; an entry with a
 * reason is listed disabled.
 */
export function ExplorerMenu(node, reasons = {})
{
    const ids = menus[NodeClass(node)].filter((id) => id === SEPARATOR || isOffered(id, node));
    return trimSeparators(ids.map((id) => id === SEPARATOR
        ? { separator: true }
        : entryModel(id, reasons)));
}

/** The entry ids a menu holds, separators left out. */
export function MenuIds(node)
{
    return ExplorerMenu(node).filter((entry) => !entry.separator).map((entry) => entry.id);
}

/** The New entries a folder offers, as record kinds: the one its folder holds. */
export function NewKindsFor(node)
{
    return MenuIds(node)
        .map((id) => entries[id].creates)
        .filter(Boolean);
}

/** The menu of the New button: every New entry, whatever folder it would sit in. */
export function NewMenu(reasons = {})
{
    return Object.keys(entries)
        .filter((id) => entries[id].creates)
        .map((id) => entryModel(id, reasons));
}

/**
 * True when an explorer key is taken: an entry ran, or the focus is in the explorer on no row
 * and the entry is one that must not fall through to the Inspector's key of the same name.
 */
export function IsKeyTaken(entryId, ran, inExplorer)
{
    return ran || (inExplorer && swallowWithoutRow.entries.includes(entryId));
}
