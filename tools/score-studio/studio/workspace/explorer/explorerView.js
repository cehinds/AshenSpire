// U, Solution Explorer: the mockup's search box, tool buttons and file tree in the pane body.
// Choosing a record selects it in Studio and opens its JSON in the Code view.
import explorer from '../config/explorer.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { OpenTab, ActivePath } from '../code/codeState.js';
import { SelectEntry } from '../gallery/galleryActions.js';
import { El, Pixels } from '../kit/el.js';
import { RevealPane } from '../hosted/revealPane.js';
import { CurrentExplorerFiles } from './explorerSource.js';
import {
    ExplorerRows,
    FolderKeys,
    FolderKeysOf,
    RowTypes,
} from './explorerModel.js';

const {
    tags,
    classes,
    ids,
    glyphs,
    kinds,
    panes,
    fileIcons,
    indent,
    attributes,
} = explorer;
const TEXT_ROOT = 'workspaceExplorer.explorer';
const NOT_WIRED_KEY = kit.textKeys.notWired;
const TIP_SEPARATOR = ' · ';
const LAST = -1;
const EXTENSION_SEPARATOR = '.';
const ui = {
    body: null,
    list: null,
    query: '',
    folded: new Set(explorer.paths.foldedByDefault),
    onlyChanged: false,
};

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
    if (file.kind !== kinds.save)
    {
        SelectEntry({
            kind: file.kind,
            id: file.ref,
        });
    }
    OpenTab(file);
    RevealPane(panes.code);
}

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

function fileRow(file, depth)
{
    const row = El(tags.div, fileRowClasses(file));
    row.style.paddingLeft = padding(depth);
    row.dataset[attributes.path] = file.path;
    const extension = file.name.split(EXTENSION_SEPARATOR).at(LAST);
    row.append(
        El(tags.span, classes.icon, fileIcons[extension] ?? fileIcons.fallback),
        El(tags.span, classes.name, file.name),
        El(tags.span, classes.grow),
    );
    if (file.changed)
    {
        row.append(El(tags.span, classes.changedMark, 'M'));
    }
    if (file.generated)
    {
        const mark = El(tags.span, classes.generatedMark, words('generatedBadge'));
        mark.title = words('generatedTip');
        row.append(mark);
    }
    row.title = fileTip(file);
    row.addEventListener(DomEvent.Click, () => openFile(file));
    return row;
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

function folderRow(entry)
{
    const row = El(tags.div, `${classes.row} ${classes.folder}`);
    row.style.paddingLeft = padding(entry.depth);
    row.dataset[attributes.folder] = entry.key;
    row.append(
        El(tags.span, classes.caret, entry.folded
            ? glyphs.folded
            : glyphs.open),
        El(tags.span, classes.icon, glyphs.folder),
        El(tags.span, classes.name, entry.name),
    );
    row.title = words('folderTip', { path: entry.key });
    row.addEventListener(DomEvent.Click, () => toggleFolder(entry.key));
    return row;
}

function buildList()
{
    const list = El(tags.div, classes.list);
    const { rows, count } = ExplorerRows(CurrentExplorerFiles(), ui);
    list.append(El(tags.div, classes.sectionLabel, words('sectionLabel', { count })));
    if (!rows.length)
    {
        list.append(El(tags.div, classes.muted, words('nothing')));
    }
    rows.forEach((row) => list.append(row.type === RowTypes.folder
        ? folderRow(row)
        : fileRow(row.file, row.depth)));
    return list;
}

/** Draws the file list again, in place; the search box keeps its focus. */
export function PaintExplorerList()
{
    if (!ui.list?.isConnected)
    {
        return;
    }
    const list = buildList();
    ui.list.replaceWith(list);
    ui.list = list;
}

function iconButton(glyph, tipName)
{
    const button = El(tags.button, classes.iconControl, glyph);
    button.title = words(tipName);
    return button;
}

function disabledButton(glyph, tipName)
{
    const button = iconButton(glyph, tipName);
    button.disabled = true;
    button.title = `${words(tipName)}${TIP_SEPARATOR}${StudioText(NOT_WIRED_KEY)}`;
    return button;
}

function collapseAll()
{
    ui.folded = new Set(FolderKeys(CurrentExplorerFiles()));
    paintExplorer();
}

function syncWithActive()
{
    const active = ActivePath();
    ui.query = '';
    FolderKeysOf(active ?? '').forEach((key) => ui.folded.delete(key));
    paintExplorer();
}

function changesButton()
{
    const button = iconButton(glyphs.changes, 'changesTip');
    button.classList.toggle(classes.on, ui.onlyChanged);
    button.addEventListener(DomEvent.Click, () =>
    {
        ui.onlyChanged = !ui.onlyChanged;
        paintExplorer();
    });
    return button;
}

function actionButton(glyph, tipName, run)
{
    const button = iconButton(glyph, tipName);
    button.addEventListener(DomEvent.Click, run);
    return button;
}

function searchBox()
{
    const search = El(tags.input, classes.control);
    search.placeholder = words('search');
    search.setAttribute(attributes.ariaLabel, words('searchLabel'));
    search.value = ui.query;
    search.addEventListener(DomEvent.Input, () =>
    {
        ui.query = search.value;
        PaintExplorerList();
    });
    return search;
}

function buildTools()
{
    const bar = El(tags.div, classes.tools);
    bar.append(
        searchBox(),
        disabledButton(glyphs.favorites, 'favoritesTip'),
        changesButton(),
        actionButton(glyphs.collapse, 'collapseTip', collapseAll),
        actionButton(glyphs.sync, 'syncTip', syncWithActive),
        disabledButton(glyphs.newFile, 'newFileTip'),
    );
    return bar;
}

function paintExplorer()
{
    if (!ui.body?.isConnected)
    {
        return;
    }
    ui.list = buildList();
    ui.body.replaceChildren(buildTools(), ui.list);
}

/** Fills U's body. */
export function DrawExplorerBody(body)
{
    ui.body = body;
    body.id = ids.explorerView;
    ui.list = null;
    body.replaceChildren(buildTools(), ui.list = buildList());
}
