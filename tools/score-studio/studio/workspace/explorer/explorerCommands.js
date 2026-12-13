// What the Solution Explorer's menu entries do. Every one goes through Studio's own command for
// the record, so the draft, the Undo history and the Save pipeline see the change as usual.
import explorer from '../config/explorerConfig.js';
import actions from '../config/explorerActions.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RenameDeployList } from '../../deployListsSource.js';
import { RenameSelectedItem } from '../../itemEdits.js';
import { SelectStudioItem } from '../../cardGallery.js';
import { state } from '../../studioState.js';
import { SelectionOptions } from '../../../workingContext.js';
import { RunTileAction } from '../../kit/tileActions.js';
import tileHandlers from '../../tileActionHandlers.json' with { type: 'json' };
import { RenameCard } from '../inspector/cardFieldEdits.js';
import { NewActions, SelectEntry } from '../gallery/galleryActions.js';
import { RenameRecord } from '../kinds/kindActions.js';
import nav from '../config/nav.json' with { type: 'json' };
import { NavigationActions } from '../nav/navActions.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { RecordsOf } from '../kinds/kindRecords.js';
import { Rules } from '../kinds/hierarchy.js';
import { NewBaseFor } from './explorerHierarchy.js';
import { FolderKind } from './explorerMenuModel.js';
import { CopyToClipboard } from '../hosted/outputClipboard.js';
import { OpenGitChangesTab } from '../hosted/gitPane.js';
import { InlineName } from '../quickControls/rename.js';
import { WorkspaceToast } from '../kit/toast.js';

const { kinds } = explorer;
const TEXT_ROOT = 'workspaceExplorer';
const NO_ACTION = null;

const NEW_RUNNERS = {
    [kinds.card]: NewActions.newCard,
    [kinds.deck]: NewActions.newDeck,
    [kinds.loadout]: NewActions.newLoadout,
    [kinds.class]: NewActions.newClass,
};

const RENAMERS = {
    [kinds.card]: RenameCard,
    [kinds.item]: renameItem,
    [kinds.deck]: (id, name) => RenameDeployList(kinds.deck, id, name),
    [kinds.loadout]: (id, name) => RenameDeployList(kinds.loadout, id, name),
    [kinds.class]: (id, name) => RenameRecord(kinds.class, id, name),
    [kinds.character]: (id, name) => RenameRecord(kinds.character, id, name),
};

// A New in a nested folder starts with the link to the record the folder sits under.
function newBase(folderKey, kind)
{
    const idFieldOf = (recordKind) => KindOf(recordKind).source.idField;
    return NewBaseFor(
        folderKey,
        kind,
        {
            kindOfFolder: FolderKind,
            rules: Rules,
            findRecord: (recordKind, ref) => RecordsOf(recordKind)
                .find((record) => String(record[idFieldOf(recordKind)])
                    .replaceAll(explorer.paths.separator, explorer.paths.separatorReplacement) === ref),
            idFieldOf,
            separator: explorer.paths.separator,
        },
    );
}

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function renameItem(key, name)
{
    const previous = state.selectedItemKey;
    SelectStudioItem(key, SelectionOptions.Deferred);
    try
    {
        RenameSelectedItem(name);
    }
    finally
    {
        if (state.selectedItemKey === key)
        {
            SelectStudioItem(previous, SelectionOptions.Deferred);
        }
    }
}

function tilePayload(file)
{
    return {
        kind: file.kind,
        id: file.ref,
        ids: [file.ref],
    };
}

function navigate(actionName, file)
{
    NavigationActions[actionName]({
        kind: file.kind,
        id: file.ref,
        tile: null,
    });
}

/**
 * Inline rename shared by the Gallery and Solution Explorer.
 * @param {HTMLElement} anchor Row or tile.
 * @param {object} record Named Studio record.
 */
export function RenameInline(anchor, record)
{
    const {
        kind,
        id,
        name,
    } = record;
    const rename = RENAMERS[kind];
    if (rename && anchor?.isConnected)
    {
        InlineName(
            anchor,
            name,
            next =>
            {
                if (next !== name)
                {
                    rename(id, next);
                }
            },
        );
    }
}

async function copyText(text)
{
    if (await CopyToClipboard(text))
    {
        WorkspaceToast(words('ask.copied', { text }), NO_ACTION);
    }
}

/** The kinds a folder's New entry can make now. */
export function CanCreate(kind)
{
    return Boolean(NEW_RUNNERS[kind]);
}

/** Why an entry cannot run now, as words, or '' when it can. */
export function UnavailableReason(id)
{
    const entry = actions.entries[id];
    if (entry.unavailableKey)
    {
        return words(entry.unavailableKey);
    }
    const creates = entry.creates;
    return creates && !CanCreate(creates)
        ? words('menu.newItemWhy')
        : '';
}

/**
 * The function each menu entry id runs for a row. hooks: { openFile(file), toggleFolder(key) }.
 * An id with no function is not wired and the menu shows it disabled.
 */
export function ExplorerRunners(node, hooks)
{
    const { file } = node;
    const runners = {
        toggleFold: () => hooks.toggleFolder(node.key),
        copyPath: () => copyText(file?.path ?? node.key),
        copyName: () => copyText(file?.label || file?.name),
    };
    for (const id of Object.keys(actions.entries).filter((name) => actions.entries[name].creates))
    {
        const kind = actions.entries[id].creates;
        runners[id] = () => NEW_RUNNERS[kind](newBase(node.key, kind));
    }
    if (!file)
    {
        runners.openInCode = runners.toggleFold;
        return runners;
    }
    return {
        ...runners,
        ...fileRunners(file, hooks),
    };
}

function fileRunners(file, hooks)
{
    const isRecord = file.kind !== kinds.save && file.kind !== kinds.source;
    const runners = {
        openInCode: () => hooks.openFile(file),
        showInGit: OpenGitChangesTab,
    };
    if (!isRecord)
    {
        return runners;
    }
    return {
        ...runners,
        showInGallery: () => SelectEntry({
            kind: file.kind,
            id: file.ref,
        }),
        peekJson: () => navigate(nav.actions.peekJson, file),
        goToCode: () => navigate(nav.actions.goToCode, file),
        findReferences: () => navigate(nav.actions.findReferences, file),
        rename: () => RenameInline(hooks.row, {
            kind: file.kind,
            id: file.ref,
            name: file.label || file.name,
        }),
        duplicate: () => RunTileAction(tileHandlers.actions.duplicate, tilePayload(file)),
        delete: () => RunTileAction(tileHandlers.actions.delete, tilePayload(file)),
    };
}
