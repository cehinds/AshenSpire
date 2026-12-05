// Keeps the types the gallery's filter ticks (Cards, Equipment, ...) across a reload, so a page
// that showed equipment shows it again. Only known types come back.
import memory from '../config/viewMemory.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import {
    GalleryFilterState,
    NotifyGalleryFilter,
    SubscribeGalleryFilter,
} from './galleryFilterState.js';

const STORAGE_KEY = `${workspaceConfig.storageKey}${memory.shownTypesSuffix}`;

/** The stored types that the filter knows, or null when nothing usable is stored. */
export function KnownShownTypes(saved, knownTypes)
{
    if (!Array.isArray(saved))
    {
        return null;
    }
    return saved.filter((type) => knownTypes.includes(type));
}

/** Puts the stored ticks back on the filter and stores every later change; call once at start. */
export function RestoreShownTypes()
{
    const { filter } = GalleryFilterState();
    const shown = KnownShownTypes(ReadStoredJson(STORAGE_KEY, null), filter.order);
    if (shown)
    {
        filter.shown = new Set(shown);
        NotifyGalleryFilter();
    }
    SubscribeGalleryFilter(() =>
    {
        WriteStoredJson(STORAGE_KEY, [...GalleryFilterState().filter.shown]);
    });
}
