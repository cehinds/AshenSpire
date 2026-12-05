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

/** The record the saved layouts are kept as. */
export function LayoutLibraryRecord(savedLayouts, defaultKey)
{
    return {
        [library.layoutsKey]: savedLayouts,
        [library.defaultKey]: defaultKey,
    };
}

/** Puts the stored saved layouts and default choice back; true when a record was found. */
export function RestoreLayoutLibrary()
{
    const record = ReadStored(STORAGE_KEY);
    if (!record)
    {
        return false;
    }
    const stored = record[library.layoutsKey];
    const layouts = Array.isArray(stored)
        ? stored.map(keptLayout).filter(Boolean)
        : [];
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
