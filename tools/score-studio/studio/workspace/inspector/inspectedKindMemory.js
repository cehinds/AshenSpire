// Keeps what the Inspector shows (a card or equipment) across a reload, so a page that had a
// gear item open shows it again. Only a known kind comes back.
import memory from '../config/viewMemory.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { GalleryKind } from '../../../workingContext.js';

const STORAGE_KEY = `${workspaceConfig.storageKey}${memory.inspectedKindSuffix}`;
const KNOWN_KINDS = Object.values(GalleryKind);

/** The stored kind when it is one the Inspector knows, else the fallback. */
export function ValidInspectedKind(saved, fallback)
{
    return KNOWN_KINDS.includes(saved)
        ? saved
        : fallback;
}

// Read before boot selects a card and the Inspector shows that, which stores a kind of its own.
const kindOfLastVisit = ValidInspectedKind(ReadStoredJson(STORAGE_KEY, null), GalleryKind.Cards);

/** The kind the Inspector showed when the page was last closed. */
export function InspectedKindOfLastVisit()
{
    return kindOfLastVisit;
}

/** Keeps the kind the Inspector shows now. */
export function SaveInspectedKind(kind)
{
    WriteStoredJson(STORAGE_KEY, kind);
}
