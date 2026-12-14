// One selection per tile kind for the gallery toolbar and the tile checkboxes. Cards keep using
// the card selection (so its batch actions still work); items, decks and loadouts keep sets here.
import toolbarConfig from './galleryToolbarConfig.js';
import { StudioUi } from './studioState.js';
import { SetTileSelectionProvider } from './kit/tileActions.js';

const CARD_KIND = toolbarConfig.tileKinds.card;
const sets = new Map();
const listeners = new Set();
const renderListeners = new Set();
let cardCache = null;

function setFor(kind)
{
    if (!sets.has(kind))
    {
        sets.set(kind, new Set());
    }
    return sets.get(kind);
}

function cardSelectedSet()
{
    if (!cardCache)
    {
        cardCache = new Set(StudioUi.cardSelectionUi?.selectedIds() || []);
    }
    return cardCache;
}

/** Tells every listener the selection moved; the card selection calls it from its own change. */
export function NotifyGallerySelectionChanged()
{
    cardCache = null;
    for (const listener of [...listeners])
    {
        listener();
    }
}

/** Tells every listener a gallery grid finished drawing, so counts of what is shown are stale. */
export function NotifyGalleryRendered()
{
    for (const listener of [...renderListeners])
    {
        listener();
    }
}

/** Runs the callback after any gallery grid render; returns the function that stops it. */
export function OnGalleryRendered(callback)
{
    renderListeners.add(callback);
    return () =>
    {
        renderListeners.delete(callback);
    };
}

/** Runs the callback after any selection change; returns the function that stops it. */
export function OnGallerySelectionChanged(callback)
{
    listeners.add(callback);
    return () =>
    {
        listeners.delete(callback);
    };
}

function cardProvider()
{
    return {
        isSelected: id => cardSelectedSet().has(id),
        setSelected: (id, checked) =>
        {
            if (checked)
            {
                StudioUi.cardSelectionUi?.select([id]);
            }
            else
            {
                StudioUi.cardSelectionUi?.deselect([id]);
            }
        },
        count: () => cardSelectedSet().size,
        selectedIds: () => [...cardSelectedSet()],
    };
}

function setProvider(kind)
{
    return {
        isSelected: id => setFor(kind).has(id),
        setSelected: (id, checked) =>
        {
            if (checked)
            {
                setFor(kind).add(id);
            }
            else
            {
                setFor(kind).delete(id);
            }
            NotifyGallerySelectionChanged();
        },
        count: () => setFor(kind).size,
        selectedIds: () => [...setFor(kind)],
    };
}

/** The selection of one tile kind: { isSelected, setSelected, count, selectedIds }. */
export function SelectionOf(kind)
{
    return kind === CARD_KIND
        ? cardProvider()
        : setProvider(kind);
}

/**
 * Apply a range in bulk so each pointer move triggers only one non-card redraw.
 * @param {string} kind Gallery object type.
 * @param {string[]} add Ids entering the range.
 * @param {string[]} remove Ids leaving the range.
 */
export function SetSelectionRange(
    kind,
    add,
    remove,
)
{
    if (!add.length && !remove.length)
    {
        return;
    }
    if (kind === CARD_KIND)
    {
        if (remove.length)
        {
            StudioUi.cardSelectionUi?.deselect(remove);
        }
        if (add.length)
        {
            StudioUi.cardSelectionUi?.select(add);
        }
        return;
    }
    const selected = setFor(kind);
    remove.forEach(id => selected.delete(id));
    add.forEach(id => selected.add(id));
    NotifyGallerySelectionChanged();
}

/** Hands every tile kind's selection to the tile kit. */
export function InstallSelectionProviders()
{
    for (const type of toolbarConfig.contentTypes.filter(candidate => candidate.tileKind))
    {
        SetTileSelectionProvider(type.tileKind, SelectionOf(type.tileKind));
    }
}

/** Selects every id in `ids` for the kind (cards select the visible cards). */
export function SelectAllOfKind(kind, ids)
{
    if (kind === CARD_KIND)
    {
        StudioUi.cardSelectionUi?.selectVisible();
        return;
    }
    const chosen = setFor(kind);
    for (const id of ids)
    {
        chosen.add(id);
    }
    NotifyGallerySelectionChanged();
}

export function ClearSelectionOfKind(kind)
{
    if (kind === CARD_KIND)
    {
        StudioUi.cardSelectionUi?.clear();
        return;
    }
    setFor(kind).clear();
    NotifyGallerySelectionChanged();
}

/** Forgets ids that no longer exist, so a deleted tile is never still selected. */
export function PruneSelection(kind, existingIds)
{
    if (kind === CARD_KIND)
    {
        return;
    }
    const chosen = setFor(kind);
    const keep = new Set(existingIds);
    for (const id of [...chosen])
    {
        if (!keep.has(id))
        {
            chosen.delete(id);
        }
    }
}
