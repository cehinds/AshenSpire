// Keeps the saved layouts and the default choice in this browser, apart from the dock, so a
// page opened with ?layout=... still has them. A reload brings them back.
import persist from '../config/panelsPersist.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { SafePanels } from './panelsLayoutCheck.js';
import {
    ReadStored,
    WriteStored,
} from './panelsStorage.js';
import {
    GetDefaultLayoutKey,
    GetSavedLayouts,
    SetDefaultLayoutKey,
    SetSavedLayouts,
} from './panelsStore.js';

const { library } = persist;
const STORAGE_KEY = `${workspaceConfig.storageKey}${library.storageSuffix}`;
// Stored entries that could not be read stay in storage, in case a later version can read them.
const skipped = { entries: [] };

function keptLayout(entry)
{
    const hasName = typeof entry?.name === 'string' && Boolean(entry.name.trim());
    const panels = SafePanels(entry?.panels);
    if (!hasName || !panels)
    {
        return null;
    }
    return {
        name: entry.name,
        panels,
        folded: Array.isArray(entry.folded)
            ? entry.folded.filter((key) => typeof key === 'string')
            : [],
    };
}

// One entry in its own try/catch: a bad one is skipped and kept raw, never crashing start-up.
function readEntry(entry, reader)
{
    try
    {
        return reader(entry);
    }
    catch
    {
        return null;
    }
}

// A kept entry that cannot be written back (JSON.stringify overflows on a very deep one) is let go.
function canBeWritten(entry)
{
    try
    {
        JSON.stringify(entry);
        return true;
    }
    catch
    {
        return false;
    }
}

/** Forgets the entries kept from an earlier read; a page that starts over calls it. */
export function ForgetSkippedLayouts()
{
    skipped.entries = [];
}

/** The record the saved layouts are kept as. */
export function LayoutLibraryRecord(savedLayouts, defaultKey)
{
    return {
        [library.layoutsKey]: [...savedLayouts, ...skipped.entries.filter(canBeWritten)],
        [library.defaultKey]: defaultKey,
    };
}

/**
 * Puts the stored saved layouts and default choice back; true when a record was found. A reader
 * other than the default may be given, for tests.
 */
export function RestoreLayoutLibrary(reader = keptLayout)
{
    const record = ReadStored(STORAGE_KEY);
    ForgetSkippedLayouts();
    if (!record)
    {
        return false;
    }
    const stored = record[library.layoutsKey];
    const entries = Array.isArray(stored)
        ? stored
        : [];
    const read = entries.map((entry) => ({ entry, kept: readEntry(entry, reader) }));
    const layouts = read.filter((item) => item.kept).map((item) => item.kept);
    skipped.entries = read.filter((item) => !item.kept).map((item) => item.entry);
    const defaultKey = record[library.defaultKey];
    SetSavedLayouts(layouts);
    SetDefaultLayoutKey(typeof defaultKey === 'string'
        ? defaultKey
        : null);
    return true;
}

/** Writes the saved layouts and the default choice. */
export function SaveLayoutLibrary()
{
    WriteStored(STORAGE_KEY, LayoutLibraryRecord(GetSavedLayouts(), GetDefaultLayoutKey()));
}
