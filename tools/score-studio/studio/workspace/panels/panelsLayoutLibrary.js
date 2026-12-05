// The saved layouts as a list you manage: names, rename, copy, reorder, which one starts a fresh
// workspace, and the files they export to and import from. Pure: no store, page or toast.
import { StudioText } from '../../../studioText.js';
import {
    ApplyPanelsLayout,
    BuiltInLayouts,
    FoldedNodeKeys,
    IsKnownSchema,
    PanelsLayoutJson,
    ResolveWindowLayout,
    SavedLayoutEntry,
} from './panelsLayoutsModel.js';
import {
    ClonePlain,
    LayoutConfig,
    ONE,
    ZERO,
} from './panelsShared.js';

const NOT_FOUND = -1;
const { library } = LayoutConfig;
const { textKeys } = library;

function sameName(left, right)
{
    return String(left).toLowerCase() === String(right).toLowerCase();
}

function builtInWords()
{
    return BuiltInLayouts().flatMap((layout) => [layout.id, layout.name]);
}

/** The key that stands for a layout in the default choice: a built-in's id, a saved one's name. */
export function LayoutKey(layout)
{
    return layout.id ?? layout.name;
}

/** The built-in layouts then the saved ones, as one list. */
export function AllLayouts(savedLayouts)
{
    return [...BuiltInLayouts(), ...savedLayouts];
}

/** The layout a key stands for (built-in id or name, then saved name), or null when none does. */
export function LayoutForKey(savedLayouts, key)
{
    if (!key)
    {
        return null;
    }
    return AllLayouts(savedLayouts).find((layout) => sameName(LayoutKey(layout), key)
        || sameName(layout.name, key)) ?? null;
}

/** The layout a fresh start and Reset use: the chosen default, else the built-in default. */
export function DefaultLayoutOf(savedLayouts, defaultKey)
{
    const chosen = LayoutForKey(savedLayouts, defaultKey);
    return chosen ?? LayoutForKey([], LayoutConfig.defaultLayoutId);
}

/** True when this layout is the one a fresh start uses. */
export function IsDefaultLayout(savedLayouts, defaultKey, layout)
{
    return LayoutKey(DefaultLayoutOf(savedLayouts, defaultKey)) === LayoutKey(layout);
}

/** The name with the first free copy number added: "My edit", then "My edit 2", "My edit 3". */
export function UniqueLayoutName(name, savedLayouts, ignoreName)
{
    const taken = [...builtInWords(), ...savedLayouts.map((layout) => layout.name)]
        .filter((word) => !ignoreName || !sameName(word, ignoreName));
    const isFree = (candidate) => !taken.some((word) => sameName(word, candidate));
    let number = library.firstCopyNumber;
    let candidate = name;
    while (!isFree(candidate))
    {
        candidate = `${name}${library.copySeparator}${number}`;
        number += ONE;
    }
    return candidate;
}

/** Why this name cannot be used for a saved layout (words), or null when it can. */
export function LayoutNameProblem(name, savedLayouts, ignoreName)
{
    const trimmed = String(name ?? '').trim();
    if (!trimmed)
    {
        return StudioText(textKeys.nameEmpty);
    }
    if (trimmed.length > library.maxNameLength)
    {
        return StudioText(textKeys.nameTooLong, { max: library.maxNameLength });
    }
    return UniqueLayoutName(trimmed, savedLayouts, ignoreName) === trimmed
        ? null
        : StudioText(textKeys.nameTaken, { name: trimmed });
}

/** True when a saved layout already has this exact name. */
export function HasSavedLayout(savedLayouts, name)
{
    return savedLayouts.some((layout) => layout.name === name);
}

/** The saved layouts with one renamed in place; its panels and place in the list stay. */
export function RenameSavedLayout(savedLayouts, name, newName)
{
    return savedLayouts.map((layout) => (layout.name === name
        ? { ...layout, name: newName }
        : layout));
}

/** A saved entry copied from any layout, built-in or saved, under a new name. */
export function CopiedLayoutEntry(layout, newName)
{
    if (layout.panels)
    {
        return SavedLayoutEntry(newName, layout.panels, layout.folded || []);
    }
    const resolved = ResolveWindowLayout(layout, []);
    return SavedLayoutEntry(newName, resolved.panels, []);
}

/** The saved layouts with one moved up (step -1) or down (step 1) in the list. */
export function MoveSavedLayout(savedLayouts, name, step)
{
    const from = savedLayouts.findIndex((layout) => layout.name === name);
    const to = from + step;
    if (from === NOT_FOUND || to < ZERO || to >= savedLayouts.length)
    {
        return savedLayouts;
    }
    const moved = [...savedLayouts];
    [moved[from], moved[to]] = [moved[to], moved[from]];
    return moved;
}

/** One saved layout as a layout file: the schema, its name and the panels' part. */
export function LayoutFileJson(entry, zoneFit)
{
    return {
        [library.schemaKey]: LayoutConfig.schema,
        [library.nameKey]: entry.name,
        ...PanelsLayoutJson(entry.panels, zoneFit, entry.folded || []),
    };
}

/** Several saved layouts as one file. */
export function LayoutBundleJson(savedLayouts, zoneFit)
{
    return {
        [library.schemaKey]: library.bundleSchema,
        [library.layoutsKey]: savedLayouts.map((entry) => LayoutFileJson(entry, zoneFit)),
    };
}

function entryFromFile(file)
{
    if (!file || typeof file !== 'object' || !IsKnownSchema(file[library.schemaKey]))
    {
        return { problem: StudioText(textKeys.importUnknownSchema) };
    }
    const read = ApplyPanelsLayout(file, {});
    if (!read.panels)
    {
        return { problem: StudioText(textKeys.importNoPanels) };
    }
    const named = String(file[library.nameKey] ?? '').trim();
    const name = (named || StudioText(textKeys.importedName)).slice(ZERO, library.maxNameLength);
    return { entry: SavedLayoutEntry(name, read.panels, FoldedNodeKeys(read.foldedKeys)) };
}

function filesOf(parsed)
{
    const isBundle = parsed?.[library.schemaKey] === library.bundleSchema;
    return isBundle && Array.isArray(parsed[library.layoutsKey])
        ? parsed[library.layoutsKey]
        : [parsed];
}

/**
 * Reads a layout file or a bundle of them: { entries, problem }. Any bad layout rejects the
 * whole file, and problem says why in words.
 */
export function ReadLayoutImport(fileText)
{
    let parsed;
    try
    {
        parsed = JSON.parse(fileText);
    }
    catch
    {
        return { entries: [], problem: StudioText(textKeys.importNotJson) };
    }
    const files = filesOf(parsed);
    const reads = files.map(entryFromFile);
    const bad = reads.find((read) => read.problem);
    if (bad || reads.length === ZERO)
    {
        return { entries: [], problem: bad?.problem ?? StudioText(textKeys.importEmpty) };
    }
    return { entries: reads.map((read) => read.entry), problem: null };
}

/** The saved layouts with imported entries added last, each renamed when its name is taken. */
export function AddImportedLayouts(savedLayouts, entries)
{
    return entries.reduce((layouts, entry) => [
        ...layouts,
        {
            ...ClonePlain(entry),
            name: UniqueLayoutName(entry.name, layouts),
        },
    ], savedLayouts);
}
