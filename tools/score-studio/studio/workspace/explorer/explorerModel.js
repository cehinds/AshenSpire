// The Solution Explorer's model: the files Studio lists as a tree, and the rows a search and the
// fold state leave. Pure: the caller passes the records, so a test can feed fixtures.
import explorer from '../config/explorerConfig.js';
import { FolderPathOf, IsNested } from './explorerHierarchy.js';

const { paths, kinds } = explorer;
const NO_ITEMS = [];
const NO_NESTING = {
    parentOf: new Map(),
    holders: new Set(),
};
const ROW_FOLDER = 'folder';
const ROW_FILE = 'file';
const LAST = -1;
const FIRST_DEPTH = 0;

function fileName(id)
{
    const safeId = String(id).replaceAll(paths.separator, paths.separatorReplacement);
    return `${safeId}${paths.extension}`;
}

function kindFolder(kind)
{
    return paths.folders[kind];
}

function safeName(id)
{
    return String(id).replaceAll(paths.separator, paths.separatorReplacement);
}

/** The file of one record: its folder from the kind, its name from the record's id. */
export function RecordFile(
    kind,
    id,
    label,
    changed = false,
    nesting = NO_NESTING,
)
{
    const name = fileName(id);
    const folder = FolderPathOf(
        kind,
        id,
        nesting,
        kindFolder,
        safeName,
        paths.separator,
    );
    return {
        path: `${folder}${paths.separator}${name}`,
        name,
        label: label || '',
        kind,
        ref: id,
        changed,
        generated: false,
    };
}

function savedFile(saved)
{
    return {
        path: saved.path,
        name: saved.path.split(paths.separator).at(LAST),
        label: '',
        kind: kinds.save,
        ref: saved.name,
        changed: false,
        generated: true,
    };
}

function sourceFileRow(sourceFile)
{
    return {
        path: sourceFile.path,
        name: sourceFile.path.split(paths.separator).at(LAST),
        label: sourceFile.label || '',
        kind: kinds.source,
        ref: sourceFile.path,
        changed: Boolean(sourceFile.changed),
        generated: false,
    };
}

/**
 * Every file the explorer lists, from the records. source: { saveFiles: [{ name, path }],
 * sourceFiles: [{ path, changed }], cards: [{ id, name, changed }], items: [{ key, name }],
 * decks: [{ id, name }], loadouts: [{ id, name }], classes: [{ id, name }],
 * characters: [{ id, name }], nesting }.
 */
export function ExplorerFiles(source)
{
    const nesting = source.nesting ?? NO_NESTING;
    const base = [
        ...(source.saveFiles || NO_ITEMS).map(savedFile),
        ...(source.sourceFiles || NO_ITEMS).map(sourceFileRow),
        ...(source.cards || NO_ITEMS)
            .map((card) => RecordFile(kinds.card, card.id, card.name, card.changed)),
        ...(source.items || NO_ITEMS)
            .map((item) => RecordFile(kinds.item, item.key, item.name, item.changed)),
        ...(source.decks || NO_ITEMS)
            .map((deck) => RecordFile(kinds.deck, deck.id, deck.name, source.decksChanged)),
        ...(source.loadouts || NO_ITEMS)
            .map((loadout) => RecordFile(
                kinds.loadout,
                loadout.id,
                loadout.name,
                source.loadoutsChanged,
                nesting,
            )),
        ...(source.characters || NO_ITEMS)
            .map((record) => RecordFile(
                kinds.character,
                record.id,
                record.name,
                false,
                nesting,
            )),
        ...(source.classes || NO_ITEMS)
            .filter((record) => !record.builtin || IsNested(kinds.class, record.id, nesting))
            .map((record) => RecordFile(
                kinds.class,
                record.id,
                record.name,
                source.decksChanged,
                nesting,
            )),
    ];
    const seen = new Set();
    return base.filter((entry) =>
    {
        if (seen.has(entry.path))
        {
            return false;
        }
        seen.add(entry.path);
        return true;
    });
}

function folderOf(parent, name)
{
    if (!parent.folders[name])
    {
        const key = parent.key
            ? `${parent.key}${paths.separator}${name}`
            : name;
        parent.folders[name] = {
            key,
            folders: {},
            files: [],
        };
    }
    return parent.folders[name];
}

/** The folders and files as nested { key, folders: { name: folder }, files }. */
export function BuildTree(files)
{
    const root = {
        key: '',
        folders: {},
        files: [],
    };
    for (const file of files)
    {
        const parts = file.path.split(paths.separator);
        const folderNames = parts.slice(FIRST_DEPTH, LAST);
        const parent = folderNames.reduce(folderOf, root);
        parent.files.push(file);
    }
    return root;
}

/** The keys of every folder in the files, outermost first. */
export function FolderKeys(files)
{
    const keys = new Set();
    for (const file of files)
    {
        FolderKeysOf(file.path).forEach((key) => keys.add(key));
    }
    return [...keys];
}

/** The folder keys that hold the path, outermost first. */
export function FolderKeysOf(path)
{
    const folderNames = path.split(paths.separator).slice(FIRST_DEPTH, LAST);
    return folderNames.map((name, at) =>
        folderNames.slice(FIRST_DEPTH, at + 1)
            .join(paths.separator)
    );
}

/** True when the text is in the file's path or its record's name; an empty query matches. */
export function FileMatches(file, query)
{
    const needle = query.trim().toLowerCase();
    if (!needle)
    {
        return true;
    }
    return `${file.path} ${file.label}`.toLowerCase().includes(needle);
}

function byName(first, second)
{
    return first.name.localeCompare(second.name);
}

function folderHasChanged(folder)
{
    if (folder.files.some((file) => file.changed))
    {
        return true;
    }
    return Object.values(folder.folders).some(folderHasChanged);
}

function pushFolderRows(
    folder,
    name,
    depth,
    view,
    rows,
)
{
    const folded = view.folded.has(folder.key) && !view.query && !view.unfold;
    rows.push({
        type: ROW_FOLDER,
        key: folder.key,
        name,
        depth,
        folded,
        hasChanged: folderHasChanged(folder),
    });
    if (folded)
    {
        return;
    }
    pushChildRows(
        folder,
        depth + 1,
        view,
        rows,
    );
}

function pushChildRows(
    folder,
    depth,
    view,
    rows,
)
{
    Object.keys(folder.folders).sort().forEach((name) =>
        pushFolderRows(
            folder.folders[name],
            name,
            depth,
            view,
            rows,
        )
    );
    [...folder.files].sort(byName).forEach((file) => rows.push({
        type: ROW_FILE,
        file,
        depth,
    }));
}

/**
 * The rows to draw. view: { query, folded: Set of folder keys, onlyChanged, accepts(file), unfold }.
 * A search, or unfold, shows every folder that holds a match, open; an empty folder is not listed.
 */
export function ExplorerRows(files, view)
{
    const shown = files.filter((file) =>
        FileMatches(file, view.query)
        && (!view.onlyChanged || file.changed)
        && (view.accepts?.(file) ?? true)
    );
    const rows = [];
    pushChildRows(
        BuildTree(shown),
        FIRST_DEPTH,
        view,
        rows,
    );
    return {
        rows,
        count: shown.length,
    };
}

export const RowTypes = Object.freeze({
    folder: ROW_FOLDER,
    file: ROW_FILE,
});
