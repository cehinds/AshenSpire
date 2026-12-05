// tools/score-studio/loadoutStore.js — the Studio's loadouts: named item lists for a class.
//
// Loadouts hold item keys (decks hold only cards). The store owns the list, announces every change
// and asks the page to record an undo point first; nothing here touches the page itself.
import loadoutConfig from './loadoutStore.json' with { type: 'json' };
import { studioLoadouts as bundledLoadouts } from '../../src/content/generated/studioLoadouts.js';
import { StudioText } from './studioText.js';
import { WithBoxArt } from './studio/boxArt/boxArtModel.js';

const SLUG_PATTERN = /[^a-z0-9]+/g;
const SLUG_EDGES = /^_+|_+$/g;
const SLUG_JOINER = '_';

let loadouts = [];
let loadedSignature = '[]';
let hasLoaded = false;
let beforeChange = null;
const listeners = new Set();

const slugify = (text) =>
{
    const clean = String(text || '').trim().toLowerCase().replace(SLUG_PATTERN, SLUG_JOINER);
    return clean.replace(SLUG_EDGES, '') || loadoutConfig.idFallbackSlug;
};

const uniqueKeys = (keys) => [...new Set((keys || []).map(String).filter(Boolean))];

function freshId(name, id)
{
    const taken = new Set(loadouts.map((row) => row.id));
    const base = id || `${loadoutConfig.idPrefix}${slugify(name)}`;
    let candidate = base;
    let suffix = loadoutConfig.firstDuplicateSuffix;
    while (taken.has(candidate))
    {
        candidate = `${base}${SLUG_JOINER}${suffix}`;
        suffix += 1;
    }
    return candidate;
}

function normalize(row, now)
{
    const normalized = {
        id: row.id,
        kind: loadoutConfig.kind,
        name: String(row.name || '').trim() || StudioText(loadoutConfig.defaultNameKey),
        assignedClassId: row.assignedClassId || null,
        itemKeys: uniqueKeys(row.itemKeys),
        deployMode: row.deployMode || loadoutConfig.deployMode,
        notes: String(row.notes || ''),
        createdAt: row.createdAt || now,
        updatedAt: now,
    };
    return WithBoxArt(normalized, row.boxArt);
}

function announce()
{
    for (const listener of [...listeners])
    {
        listener(ListLoadouts());
    }
}

let undoPointSuspended = false;

/** Runs edits the caller already recorded an undo point for. */
export function RunWithoutUndoPoint(edits)
{
    undoPointSuspended = true;
    try
    {
        edits();
    }
    finally
    {
        undoPointSuspended = false;
    }
}

// Every mutation goes through here so the page records one undo point before it changes.
function change(mutate)
{
    if (beforeChange && !undoPointSuspended)
    {
        beforeChange();
    }
    mutate();
    announce();
}

/** The page's hook run before each mutation (an undo point); null clears it. */
export function SetLoadoutBeforeChange(callback)
{
    beforeChange = callback;
}

/** A copy of every loadout, in list order. */
export function ListLoadouts()
{
    return structuredClone(loadouts);
}

/** A copy of one loadout, or null. */
export function GetLoadout(id)
{
    const row = loadouts.find((entry) => entry.id === id);
    return row
        ? structuredClone(row)
        : null;
}

function signatureOf(rows)
{
    return JSON.stringify(rows.map(({ createdAt, updatedAt, ...rest }) => rest));
}

/** True when the list differs from what the shipped file held when it was loaded. */
export function LoadoutsChanged()
{
    return signatureOf(loadouts) !== loadedSignature;
}

/** Test seam: forget that the shipped file was read. */
export function ResetLoadoutsLoaded()
{
    hasLoaded = false;
}

/** Takes the current list as what the shipped file holds, after a Save wrote it. */
export function MarkLoadoutsSaved()
{
    loadedSignature = signatureOf(loadouts);
}

/** Replaces the whole list (load, undo, draft restore) without an undo point. */
/** Puts each row in place of the loadout with its id, or appends it; one change, no undo point. */
export function MergeLoadouts(rows)
{
    const incoming = (Array.isArray(rows) ? rows : []).filter((row) => row && row.id);
    const incomingIds = new Set(incoming.map((row) => row.id));
    const kept = loadouts.filter((row) => !incomingIds.has(row.id));
    ReplaceLoadouts([
        ...kept,
        ...incoming,
    ]);
    return incoming.length;
}

export function ReplaceLoadouts(rows, { silent = false } = {})
{
    const now = new Date().toISOString();
    loadouts = (Array.isArray(rows) ? rows : [])
        .filter((row) => row && row.id)
        .map((row) => ({
            ...normalize(row, row.updatedAt || now),
            updatedAt: row.updatedAt || now,
        }));
    if (!silent)
    {
        announce();
    }
}

export function CreateLoadout({ name, assignedClassId = null, itemKeys = [], boxArt = null } = {})
{
    const row = normalize(
        {
            id: freshId(name),
            name,
            assignedClassId,
            itemKeys,
            boxArt,
        },
        new Date().toISOString(),
    );
    change(() =>
    {
        loadouts = [
            ...loadouts,
            row,
        ];
    });
    return structuredClone(row);
}

/** Adds the loadout, or replaces the one with the same id (keeping its createdAt). */
export function UpsertLoadout(loadout)
{
    const existing = loadouts.find((row) => row.id === loadout.id);
    const row = normalize(
        {
            ...loadout,
            id: loadout.id || freshId(loadout.name),
            createdAt: existing?.createdAt || loadout.createdAt,
        },
        new Date().toISOString(),
    );
    change(() =>
    {
        loadouts = existing
            ? loadouts.map((entry) => (entry.id === row.id ? row : entry))
            : [
                ...loadouts,
                row,
            ];
    });
    return structuredClone(row);
}

/** Puts the loadouts in the given id order; ids not listed keep their place after. */
export function ReorderLoadouts(orderedIds)
{
    const rank = new Map(orderedIds.map((id, at) => [id, at]));
    const listed = loadouts.filter(row => rank.has(row.id));
    const unlisted = loadouts.filter(row => !rank.has(row.id));
    listed.sort((first, second) => rank.get(first.id) - rank.get(second.id));
    change(() =>
    {
        loadouts = [
            ...listed,
            ...unlisted,
        ];
    });
}

/** True when a loadout was removed. */
export function RemoveLoadout(id)
{
    if (!loadouts.some((row) => row.id === id))
    {
        return false;
    }
    change(() =>
    {
        loadouts = loadouts.filter((row) => row.id !== id);
    });
    return true;
}

function sameKeys(left, right)
{
    return left.length === right.length && left.every((key, at) => key === right[at]);
}

function editItemKeys(id, edit)
{
    const existing = loadouts.find((row) => row.id === id);
    if (!existing)
    {
        return null;
    }
    const nextKeys = uniqueKeys(edit(existing.itemKeys));
    if (sameKeys(nextKeys, existing.itemKeys))
    {
        return structuredClone(existing);
    }
    return UpsertLoadout({
        ...existing,
        itemKeys: nextKeys,
    });
}

/** Adds keys the loadout lacks; adding a key it already holds changes nothing. */
export function AddItemsToLoadout(id, itemKeys)
{
    return editItemKeys(id, (current) => [
        ...current,
        ...uniqueKeys(itemKeys),
    ]);
}

export function RemoveItemsFromLoadout(id, itemKeys)
{
    const doomed = new Set(uniqueKeys(itemKeys));
    return editItemKeys(id, (current) => current.filter((key) => !doomed.has(key)));
}

/** Runs the callback after every change; returns the function that stops it. */
export function OnLoadoutsChanged(callback)
{
    listeners.add(callback);
    return () =>
    {
        listeners.delete(callback);
    };
}

/** The shipped file's document as a list of loadouts; [] when the file has none. */
export function LoadoutsFromDocument(document)
{
    return Array.isArray(document?.loadouts)
        ? document.loadouts
        : [];
}

/** The document the shipped file holds for the current list. */
export function LoadoutsDocument()
{
    return {
        schema: loadoutConfig.schema,
        name: loadoutConfig.fileName,
        loadouts: ListLoadouts(),
    };
}

/** True once the shipped file was read (or is known to be absent); a Save needs it. */
export function LoadoutsLoaded()
{
    return hasLoaded;
}

function markLoaded()
{
    hasLoaded = true;
    loadedSignature = signatureOf(loadouts);
}

/**
 * Loads the shipped file. A missing file (404) is an empty list; any other failure leaves the
 * store not loaded, so nothing writes an empty list over the file. Without `fromSource` (a
 * published channel Studio) the channel's own generated module is the shipped list.
 */
export async function LoadShippedLoadouts(
    fetchImpl = fetch,
    { fromSource = true, bundled = bundledLoadouts } = {},
)
{
    if (!fromSource)
    {
        ReplaceLoadouts(LoadoutsFromDocument(bundled), { silent: true });
        markLoaded();
        return;
    }
    try
    {
        const response = await fetchImpl(loadoutConfig.shippedPath);
        if (response.status === loadoutConfig.missingStatus)
        {
            ReplaceLoadouts([], { silent: true });
        }
        else if (!response.ok)
        {
            return;
        }
        else
        {
            ReplaceLoadouts(LoadoutsFromDocument(await response.json()), { silent: true });
        }
    }
    catch
    {
        return;
    }
    markLoaded();
}
