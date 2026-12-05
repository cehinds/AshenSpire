// The Solution Explorer's filters as pure predicates: search, Active, Changed and Content only,
// and how the remembered state is read back. The caller passes the context, so a test can feed it.
import explorer from '../config/explorer.json' with { type: 'json' };
import actions from '../config/explorerActions.json' with { type: 'json' };
import { FileMatches } from './explorerModel.js';

const { filters } = actions;
const { paths, kinds } = explorer;
const FIRST = 0;
const NO_PATHS = new Set();

/** The filter state a fresh explorer starts with. */
export function DefaultFilters()
{
    return { ...filters.defaults };
}

/** The remembered text turned back into filter state; anything unreadable gives the defaults. */
export function ReadFilters(text)
{
    const defaults = DefaultFilters();
    try
    {
        const saved = JSON.parse(text);
        return Object.fromEntries(Object.keys(defaults).map((name) => [
            name,
            typeof saved?.[name] === typeof defaults[name]
                ? saved[name]
                : defaults[name],
        ]));
    }
    catch
    {
        return defaults;
    }
}

/** The text that remembers the filter state. */
export function WriteFilters(state)
{
    return JSON.stringify(Object.fromEntries(Object.keys(filters.defaults)
        .map((name) => [name, state[name]])));
}

/** The folder a path sits in first, or '' for a file at the root. */
export function TopFolder(path)
{
    const parts = path.split(paths.separator);
    return parts.length > 1
        ? parts[FIRST]
        : '';
}

/** True for a file in an engine or tool folder, which Content only hides. */
export function IsEnginePath(path)
{
    return filters.engineFolders.includes(TopFolder(path));
}

/**
 * The paths of the files the work is on now. context: { tabPaths, selected: { kind: id },
 * openLists: { kind: [id] } }. A record counts when it is selected or open in the Deploy pane.
 */
export function ActivePaths(files, context)
{
    const tabPaths = new Set(context.tabPaths || []);
    const active = new Set();
    for (const file of files)
    {
        const isSelected = context.selected?.[file.kind] === file.ref;
        const isOpenList = (context.openLists?.[file.kind] || []).includes(file.ref);
        if (tabPaths.has(file.path) || isSelected || isOpenList)
        {
            active.add(file.path);
        }
    }
    return active;
}

/** True when the file passes every filter that is on. */
export function PassesFilters(file, state, activePaths = NO_PATHS)
{
    return FileMatches(file, state.query || '')
        && (!state.changed || file.changed)
        && (!state.active || activePaths.has(file.path))
        && (!state.contentOnly || !IsEnginePath(file.path));
}

/** The files that pass the filters. */
export function FilterFiles(files, state, activePaths = NO_PATHS)
{
    return files.filter((file) => PassesFilters(file, state, activePaths));
}

/** True when any narrowing filter is on, so an empty list can say why. */
export function IsFiltering(state)
{
    return Boolean(state.query?.trim() || state.active || state.changed || state.contentOnly);
}

/**
 * The path of the selected record's file, else null. The kind selected last comes first, so
 * choosing equipment after a card follows the equipment.
 */
export function SelectedPath(files, selected, latestKind = null)
{
    const order = [kinds.card, kinds.item]
        .sort((first, second) => Number(second === latestKind) - Number(first === latestKind));
    const chosen = order
        .map((kind) => files.find((file) => file.kind === kind && file.ref === selected?.[kind]))
        .find(Boolean);
    return chosen?.path ?? null;
}
