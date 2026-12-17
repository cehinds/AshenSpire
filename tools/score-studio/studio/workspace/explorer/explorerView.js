// U, Solution Explorer: the mockup's tool row and file tree in the pane body. Choosing a record
// selects it in Studio and opens its JSON in the Code view; a right-click opens the row's menu.
import explorer from '../config/explorerConfig.js';
import actions from '../config/explorerActions.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { OpenTab, ActivePath } from '../code/codeState.js';
import { SelectEntry } from '../gallery/galleryActions.js';
import { El, Pixels } from '../kit/el.js';
import { MarkFocusKey } from '../kit/menu.js';
import { RevealPane } from '../hosted/revealPane.js';
import { CurrentExplorerFiles, ExplorerActiveContext } from './explorerSource.js';
import { WireRowDrag } from './explorerDnd.js';
import {
    ActivePaths,
    FilterFiles,
    IsFiltering,
    SelectedPath,
} from './explorerFilters.js';
import {
    KeepRows,
    PatchFileRow,
    PatchFolderRow,
    RowKey,
    RowSignature,
} from './explorerKeep.js';
import { OpenExplorerMenu } from './explorerMenu.js';
import {
    ExplorerRows,
    FolderKeys,
    FolderKeysOf,
    RowTypes,
} from './explorerModel.js';
import { LoadFilters, SaveFilters } from './explorerStore.js';
import { BuildExplorerTools } from './explorerToolbar.js';

const {
    classes,
    ids,
    glyphs,
    kinds,
    panes,
    fileIcons,
    indent,
    attributes,
    visibility,
    changedMarkText,
} = explorer;
const TEXT_ROOT = 'workspaceExplorer.explorer';
const LAST = -1;
const EXTENSION_SEPARATOR = '.';
const QUERY = 'query';
const ROW_SELECTOR = `.${classes.row.split(' ').at(0)}`;
const TAB_INDEX = 0;
const ui = {
    body: null,
    list: null,
    filters: LoadFilters(),
    folded: new Set(explorer.paths.foldedByDefault),
    syncedPath: null,
    scrollPending: false,
    focusKey: null,
    stale: false,
    records: new Map(),
    label: null,
    empty: null,
};
const rowNodes = new WeakMap();

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function padding(depth)
{
    return Pixels(indent.basePx + depth * indent.stepPx);
}

function openFile(file)
{
    if (file.kind !== kinds.save && file.kind !== kinds.source)
    {
        SelectEntry({
            kind: file.kind,
            id: file.ref,
        });
    }
    OpenTab(file);
    RevealPane(panes.code);
}

function toggleFolder(key)
{
    if (ui.folded.has(key))
    {
        ui.folded.delete(key);
    }
    else
    {
        ui.folded.add(key);
    }
    PaintExplorerList();
}

const hooks = {
    openFile,
    toggleFolder,
};

function fileRowClasses(file)
{
    return [
        classes.row,
        classes.file,
        file.path === ActivePath()
            ? classes.active
            : '',
        file.changed
            ? classes.changed
            : '',
    ].filter(Boolean).join(' ');
}

function fileTip(file)
{
    return file.label
        ? words('recordTip', {
            name: file.label,
            path: file.path,
        })
        : words('fileTip', { path: file.path });
}

// Every row takes the focus, so the keys and the menu key know which row they act on.
function wireRow(row, node, focusKey)
{
    rowNodes.set(row, node);
    MarkFocusKey(row, `${actions.focusKeyPrefix}${focusKey}`);
    row.tabIndex = TAB_INDEX;
    row.addEventListener(DomEvent.Focus, () =>
    {
        ui.focusKey = focusKey;
    });
    row.addEventListener(DomEvent.ContextMenu, (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        row.focus();
        OpenExplorerMenu(rowNodes.get(row), event, hooks, row);
    });
}

function fileRow(file, depth)
{
    const row = El(DomTag.Div, fileRowClasses(file));
    row.style.paddingLeft = padding(depth);
    row.dataset[attributes.path] = file.path;
    const extension = file.name.split(EXTENSION_SEPARATOR).at(LAST);
    row.append(
        El(DomTag.Span, classes.icon, fileIcons[extension] ?? fileIcons.fallback),
        El(DomTag.Span, classes.name, file.name),
        El(DomTag.Span, classes.grow),
    );
    if (file.changed)
    {
        row.append(El(DomTag.Span, classes.changedMark, changedMarkText));
    }
    if (file.generated)
    {
        const mark = El(DomTag.Span, classes.generatedMark, words('generatedBadge'));
        mark.title = words('generatedTip');
        row.append(mark);
    }
    row.title = fileTip(file);
    row.addEventListener(DomEvent.Click, () => openFile(rowNodes.get(row).file));
    wireRow(row, { file }, file.path);
    WireRowDrag(row, file);
    return row;
}

function folderTip(entry)
{
    return entry.hasChanged
        ? StudioText(explorer.textKeys.folderChangedTip, { path: entry.key })
        : words('folderTip', { path: entry.key });
}

function folderRow(entry)
{
    const row = El(DomTag.Div, `${classes.row} ${classes.folder}`);
    if (entry.hasChanged)
    {
        row.classList.add(classes.folderChanged);
    }
    row.style.paddingLeft = padding(entry.depth);
    row.dataset[attributes.folder] = entry.key;
    row.append(
        El(DomTag.Span, classes.caret, entry.folded
            ? glyphs.folded
            : glyphs.open),
        El(DomTag.Span, classes.icon, glyphs.folder),
        El(DomTag.Span, classes.name, entry.name),
    );
    if (entry.hasChanged)
    {
        row.append(
            El(DomTag.Span, classes.grow),
            El(DomTag.Span, classes.folderDot),
        );
    }
    row.title = folderTip(entry);
    row.addEventListener(DomEvent.Click, () => toggleFolder(entry.key));
    wireRow(row, { key: entry.key }, entry.key);
    return row;
}

// A kept row follows the file's or folder's state without being rebuilt; its menu and click read
// the node set here.
function patchFileRow(row, file)
{
    rowNodes.set(row, { file });
    PatchFileRow(row, file.path === ActivePath(), Boolean(file.changed));
}

function patchFolderRow(row, entry)
{
    rowNodes.set(row, { key: entry.key });
    if (PatchFolderRow(row, entry.folded, Boolean(entry.hasChanged)))
    {
        row.title = folderTip(entry);
    }
}

// Follow the selection: open the folders that hold the selected record, once per new selection.
function revealSelected(files)
{
    if (!ui.filters.sync)
    {
        ui.syncedPath = null;
        return;
    }
    const context = ExplorerActiveContext();
    const path = SelectedPath(files, context.selected, context.latestKind) ?? ActivePath();
    if (!path || path === ui.syncedPath)
    {
        return;
    }
    ui.syncedPath = path;
    ui.scrollPending = true;
    FolderKeysOf(path).forEach((key) => ui.folded.delete(key));
}

function listRows(files)
{
    const active = ActivePaths(files, ExplorerActiveContext());
    return ExplorerRows(files, {
        query: '',
        folded: ui.folded,
        onlyChanged: false,
        unfold: IsFiltering(ui.filters),
        accepts: (file) => FilterFiles([file], ui.filters, active).length > 0,
    });
}

function rowEntry(row)
{
    if (row.type === RowTypes.folder)
    {
        return {
            key: RowKey(row.type, row.key),
            signature: RowSignature([row.key, row.name, row.depth]),
            build: () => folderRow(row),
            patch: (node) => patchFolderRow(node, row),
        };
    }
    const { file } = row;
    return {
        key: RowKey(row.type, file.path),
        signature: RowSignature([
            file.path,
            file.name,
            file.kind,
            file.ref,
            file.label,
            file.generated,
            row.depth,
        ]),
        build: () => fileRow(file, row.depth),
        patch: (node) => patchFileRow(node, file),
    };
}

function setText(node, text)
{
    if (node.textContent !== text)
    {
        node.textContent = text;
    }
}

// Rows keep their nodes by key: a redraw adds, removes and patches only what changed.
function fillList(list)
{
    const files = CurrentExplorerFiles();
    revealSelected(files);
    const { rows, count } = listRows(files);
    setText(ui.label, words('sectionLabel', { count }));
    const heads = [ui.label];
    if (!rows.length)
    {
        ui.empty ??= El(DomTag.Div, classes.muted, words('nothing'));
        heads.push(ui.empty);
    }
    ui.records = KeepRows(list, heads, ui.records, rows.map(rowEntry));
}

function buildList()
{
    ui.records = new Map();
    ui.label = El(DomTag.Div, classes.sectionLabel);
    ui.empty = null;
    const list = El(DomTag.Div, classes.list);
    fillList(list);
    return list;
}

function focusedKey(list)
{
    return list.contains(document.activeElement)
        ? ui.focusKey
        : null;
}

function refocus(list, key)
{
    if (!key)
    {
        return;
    }
    [...list.querySelectorAll(ROW_SELECTOR)]
        .find((row) => (row.dataset[attributes.path] ?? row.dataset[attributes.folder]) === key)
        ?.focus();
}

// Every paint ends here, so a path picked up by any paint scrolls at once, not on a later repaint.
// A list not yet in the page (a pane body still being built) gets one more try on the next frame.
function scrollToSync(list, canWait = true)
{
    if (!ui.filters.sync || !ui.scrollPending || !list)
    {
        return;
    }
    if (!list.isConnected)
    {
        if (canWait)
        {
            requestAnimationFrame(() => scrollToSync(ui.list, false));
        }
        return;
    }
    ui.scrollPending = false;
    const rows = [...list.querySelectorAll(ROW_SELECTOR)];
    rows.find((row) => row.dataset[attributes.path] === ui.syncedPath)
        ?.scrollIntoView(actions.scroll);
}

// Hidden while it sits in a flyout that is shut, or in a box with no layout.
function isShown()
{
    const flyout = ui.body.closest(visibility.flyoutSelector);
    const flyoutShut = Boolean(flyout) && !ui.body.closest(visibility.openFlyoutSelector);
    return !flyoutShut && ui.body.getClientRects().length > 0;
}

/** Draws the file list again, in place; the search box and the focused row keep their focus. */
export function PaintExplorerList()
{
    if (!ui.list?.isConnected)
    {
        return;
    }
    if (!isShown())
    {
        ui.stale = true;
        return;
    }
    ui.stale = false;
    const key = focusedKey(ui.list);
    fillList(ui.list);
    refocus(ui.list, key);
    scrollToSync(ui.list);
}

function collapseAll()
{
    ui.folded = new Set(FolderKeys(CurrentExplorerFiles()));
    paintExplorer();
}

function changeFilter(name, value)
{
    ui.filters[name] = value;
    SaveFilters(ui.filters);
    if (name === QUERY)
    {
        PaintExplorerList();
        return;
    }
    paintExplorer();
}

function paintExplorer()
{
    if (!ui.body?.isConnected)
    {
        return;
    }
    ui.list = buildList();
    ui.body.replaceChildren(buildTools(), ui.list);
    scrollToSync(ui.list);
}

function buildTools()
{
    return BuildExplorerTools({
        filters: ui.filters,
        change: changeFilter,
        collapseAll,
        hooks,
    });
}

/** Draws the list that waited while the explorer was hidden, once it shows. */
export function PaintExplorerIfStale()
{
    if (ui.stale)
    {
        PaintExplorerList();
    }
}

/** Fills U's body. */
export function DrawExplorerBody(body)
{
    ui.body = body;
    ui.stale = false;
    body.id = ids.explorerView;
    ui.list = null;
    body.replaceChildren(buildTools(), ui.list = buildList());
    scrollToSync(ui.list);
}

/** The node of the row that has the focus, or null. */
export function FocusedExplorerNode()
{
    const row = document.activeElement?.closest?.(ROW_SELECTOR);
    return row
        ? rowNodes.get(row) ?? null
        : null;
}

/** The row that has the focus. */
export function FocusedExplorerRow()
{
    return document.activeElement?.closest?.(ROW_SELECTOR) ?? null;
}

/** The hooks the menu and the keys run an entry with. */
export const ExplorerHooks = hooks;
