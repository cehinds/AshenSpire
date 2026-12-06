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

/**
 * The stored types that the filter knows, or null when nothing usable is stored. The memory is
 * { shown, known }, or a bare list from before it kept what it knew (read as knowing only the
 * kinds in memory.legacyShownKinds). A type the memory did not know, because it did not exist
 * yet, shows by default.
 */
export function KnownShownTypes(saved, knownTypes)
{
    const memoryOf = Array.isArray(saved)
        ? {
            shown: saved,
            known: memory.legacyShownKinds,
        }
        : saved;
    if (!Array.isArray(memoryOf?.shown))
    {
        return null;
    }
    const unknownToMemory = knownTypes.filter((type) => !(memoryOf.known ?? []).includes(type));
    return [
        ...memoryOf.shown.filter((type) => knownTypes.includes(type)),
        ...unknownToMemory.filter((type) => !memoryOf.shown.includes(type)),
    ];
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
        const { filter } = GalleryFilterState();
        WriteStoredJson(STORAGE_KEY, {
            shown: [...filter.shown],
            known: [...filter.order],
        });
    });
}
