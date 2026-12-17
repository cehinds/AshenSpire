// The saved layouts as a list you manage: names, rename, copy, reorder, which one starts a fresh
// workspace, and the files they export to and import from. Pure: no store, page or toast.
import { StudioText } from '../../../studioText.js';
import {
    ApplyPanelsLayout,
    BuiltInLayouts,
    DefaultLayoutOf,
    FoldedNodeKeys,
    IsKnownSchema,
    LayoutKey,
    PanelsLayoutJson,
    ResolveWindowLayout,
    SameLayoutName,
    SavedLayoutEntry,
} from './panelsLayoutsModel.js';
import {
    IsFoldList,
    SafePanels,
} from './panelsLayoutCheck.js';
import {
    ClonePlain,
    LayoutConfig,
    ONE,
    ZoneFitConfig,
    ZERO,
} from './panelsShared.js';

const NOT_FOUND = -1;
const { library } = LayoutConfig;
const { textKeys } = library;

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function builtInWords()
{
    return BuiltInLayouts().flatMap((layout) => [layout.id, layout.name]);
}

/** True when this layout is the one a fresh start uses. */
export function IsDefaultLayout(savedLayouts, defaultKey, layout)
{
    return LayoutKey(DefaultLayoutOf(savedLayouts, defaultKey)) === LayoutKey(layout);
}

/** The name with a copy number added, its base trimmed so the whole fits the name limit. */
function numberedName(name, number)
{
    const suffix = `${library.copySeparator}${number}`;
    const base = name.slice(ZERO, library.maxNameLength - suffix.length);
    return `${base}${suffix}`;
}

/** The name with the first free copy number added: "My edit", then "My edit 2", "My edit 3". */
export function UniqueLayoutName(name, savedLayouts, ignoreName, builtInNames = builtInWords())
{
    const taken = [...builtInNames, ...savedLayouts.map((layout) => layout.name)]
        .filter((word) => !ignoreName || !SameLayoutName(word, ignoreName));
    const isFree = (candidate) => !taken.some((word) => SameLayoutName(word, candidate));
    let number = library.firstCopyNumber;
    let candidate = name;
    while (!isFree(candidate))
    {
        candidate = numberedName(name, number);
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

/** The file a layout exports to: its name made safe, then the layout file ending. */
export function LayoutFileName(name)
{
    const unsafe = new RegExp(library.fileNameUnsafe, library.fileNameFlags);
    const safe = String(name).replace(unsafe, library.fileNameFiller).trim();
    return `${safe || library.fileNameFallback}${library.exportFileSuffix}`;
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

function importName(file)
{
    const raw = file[library.nameKey];
    if (raw === undefined)
    {
        return StudioText(textKeys.importedName);
    }
    if (typeof raw !== 'string' || !raw.trim())
    {
        return null;
    }
    return raw.trim().length > library.maxNameLength
        ? null
        : raw.trim();
}

function readPanels(file)
{
    const folds = file.foldedSections;
    const foldsOk = folds === undefined || IsFoldList(folds);
    const panels = SafePanels(file.panels);
    if (!foldsOk || !panels)
    {
        return null;
    }
    try
    {
        return ApplyPanelsLayout({ ...file, panels }, {});
    }
    catch
    {
        return null;
    }
}

function entryFromFile(file)
{
    if (!isPlainObject(file) || !IsKnownSchema(file[library.schemaKey]))
    {
        return { problem: StudioText(textKeys.importUnknownSchema) };
    }
    const read = readPanels(file);
    if (!read?.panels)
    {
        return { problem: StudioText(textKeys.importNoPanels) };
    }
    const name = importName(file);
    if (!name)
    {
        return { problem: StudioText(textKeys.importBadName, { max: library.maxNameLength }) };
    }
    const entry = SavedLayoutEntry(name, read.panels, FoldedNodeKeys(read.foldedKeys));
    if (!IsLayoutSmallEnough(entry))
    {
        return { problem: StudioText(textKeys.importLayoutTooBig, { max: MaxLayoutBytes() }) };
    }
    return { entry };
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
    if (typeof fileText !== 'string' || fileText.length > library.maxImportBytes)
    {
        return {
            entries: [],
            problem: StudioText(textKeys.importTooBig, { max: library.maxImportBytes }),
        };
    }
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
    if (files.length > library.maxSavedLayouts)
    {
        return {
            entries: [],
            problem: StudioText(textKeys.importTooMany, { max: library.maxSavedLayouts }),
        };
    }
    const reads = files.map(entryFromFile);
    const bad = reads.find((read) => read.problem);
    if (bad || reads.length === ZERO)
    {
        return { entries: [], problem: bad?.problem ?? StudioText(textKeys.importEmpty) };
    }
    return { entries: reads.map((read) => read.entry), problem: null };
}

/** The most characters one saved layout may take in a layout file. */
export function MaxLayoutBytes()
{
    return Math.floor((library.maxImportBytes - library.bundleOverheadBytes)
        / library.maxSavedLayouts);
}

function bundleLength(layouts)
{
    const bundle = LayoutBundleJson(layouts, ZoneFitConfig.zoneFit);
    return JSON.stringify(bundle, null, library.jsonIndent).length;
}

/**
 * How many characters this layout adds to an Export all file, indented as it sits there. The name
 * counts at its longest, so any valid rename, copy or collision rename still fits.
 */
export function LayoutBytes(entry)
{
    const longest = { ...entry, name: library.sizeNameFiller.repeat(library.maxNameLength) };
    return bundleLength([longest]) - bundleLength([]);
}

/** True when the layout is small enough that a full library still exports as one file. */
export function IsLayoutSmallEnough(entry)
{
    return LayoutBytes(entry) <= MaxLayoutBytes();
}

/** How many more saved layouts the library takes before it is full. */
export function RoomForLayouts(savedLayouts)
{
    return Math.max(ZERO, library.maxSavedLayouts - savedLayouts.length);
}

/** The saved layouts too big for an Export all file (a store from before the cap). */
export function OversizedLayouts(savedLayouts)
{
    return savedLayouts.filter((layout) => !IsLayoutSmallEnough(layout));
}

/** The saved layouts one Export all writes: those small enough, the first ones that fit. */
export function ExportableLayouts(savedLayouts)
{
    return savedLayouts
        .filter((layout) => IsLayoutSmallEnough(layout))
        .slice(ZERO, library.maxSavedLayouts);
}

/** The saved layouts with imported entries added last, each renamed when its name is taken. */
export function AddImportedLayouts(savedLayouts, entries)
{
    const builtInNames = builtInWords();
    return entries.reduce((layouts, entry) => [
        ...layouts,
        {
            ...ClonePlain(entry),
            name: UniqueLayoutName(entry.name, layouts, undefined, builtInNames),
        },
    ], savedLayouts);
}
