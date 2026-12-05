// Keeps the saved layouts and the default choice in this browser, apart from the dock, so a
// page opened with ?layout=... still has them. A reload brings them back.
import persist from '../config/panelsPersist.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { IsSafePanels } from './panelsLayoutCheck.js';
import { IsLayoutSmallEnough } from './panelsLayoutLibrary.js';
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

function isSavedLayout(entry)
{
    return typeof entry?.name === 'string'
        && Boolean(entry.name.trim())
        && IsSafePanels(entry.panels)
        && IsLayoutSmallEnough(keptLayout(entry));
}

function keptLayout(entry)
{
    return {
        name: entry.name,
        panels: entry.panels,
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
        ? stored.filter(isSavedLayout).map(keptLayout)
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
