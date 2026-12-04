// What the gallery toolbar's class, kind and sort choices do to a list of rows. Pure: the galleries
// and the lists view pass rows in and read rows back; nothing here touches the page.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };

const {
    classes: classConfig,
    defaultSort,
    sortIds,
} = toolbarConfig;
const NOT_FOUND = -1;
const { contentTypes } = toolbarConfig;

const views = new Map();

/** The one view a gallery keeps (cards, items, decks, loadouts), made on first use. */
export function ToolbarViewFor(galleryKey)
{
    if (!views.has(galleryKey))
    {
        views.set(galleryKey, CreateToolbarView());
    }
    return views.get(galleryKey);
}

/** Every view one content choice drives: All drives them all, so a filter holds across kinds. */
export function ViewsFor(contentId)
{
    const contentIds = contentId === toolbarConfig.allContentId
        ? toolbarConfig.contentTypes.map(type => type.id)
        : [contentId];
    return contentIds.map(ToolbarViewFor);
}

/** A fresh view: every class, no kind filter, the default sort. */
export function CreateToolbarView()
{
    return {
        classId: classConfig.allId,
        sort: defaultSort,
        kinds: new Set(),
    };
}

/** How many choices narrow the view: a class, each kind, and a sort that is not the default. */
export function ToolbarFilterCount(view)
{
    const classCount = view.classId === classConfig.allId
        ? 0
        : 1;
    const sortCount = view.sort === defaultSort
        ? 0
        : 1;
    return classCount + view.kinds.size + sortCount;
}

/** True when a row's class and kind pass the view. */
export function MatchesToolbar(view, row)
{
    const rowClass = row.classId || classConfig.classlessId;
    if (view.classId !== classConfig.allId && rowClass !== view.classId)
    {
        return false;
    }
    return view.kinds.size === 0 || view.kinds.has(row.kind);
}

/** The class picker rows: All first, the classes in the configured order, then Classless. */
export function ClassPickerRows(classes, labels)
{
    return [
        {
            id: classConfig.allId,
            label: labels.all,
        },
        ...ApplyCustomOrder(classes, classConfig.order, row => row.id).map(row => ({
            id: row.id,
            label: row.name || row.id,
        })),
        {
            id: classConfig.classlessId,
            label: labels.classless,
        },
    ];
}

/**
 * The full order after a reorder of the shown ids: the shown ids take, in their new order, the
 * places the shown ids held; every hidden id keeps its place. Shown ids not in the full order
 * go last.
 */
export function MergeVisibleOrder(fullOrder, newVisibleOrder)
{
    const shown = new Set(newVisibleOrder);
    const queue = [...newVisibleOrder];
    const merged = fullOrder.map(id => (shown.has(id)
        ? queue.shift()
        : id));
    return [
        ...merged,
        ...queue,
    ];
}

/** Rows in `order` first (other ids keep their place after), the way a custom sort lists them. */
export function ApplyCustomOrder(rows, order, idOf)
{
    if (!order?.length)
    {
        return rows;
    }
    const rank = new Map(order.map((id, at) => [id, at]));
    const known = rows.filter(row => rank.has(idOf(row)));
    const unknown = rows.filter(row => !rank.has(idOf(row)));
    known.sort((first, second) => rank.get(idOf(first)) - rank.get(idOf(second)));
    return [
        ...known,
        ...unknown,
    ];
}

function byName(first, second, accessors)
{
    return accessors.nameOf(first).localeCompare(accessors.nameOf(second));
}

/** The rows in the view's sort; custom keeps `order`, name and class sort a copy. */
export function SortRows(view, rows, accessors, order)
{
    if (view.sort === sortIds.name)
    {
        return [...rows].sort((first, second) => byName(first, second, accessors));
    }
    if (view.sort === sortIds.class)
    {
        return [...rows].sort((first, second) =>
            (accessors.classOf(first) || classConfig.classlessId)
                .localeCompare(accessors.classOf(second) || classConfig.classlessId)
            || byName(first, second, accessors)
        );
    }
    return ApplyCustomOrder(rows, order, accessors.idOf);
}

/**
 * The order after moving `movingIds` to sit before `beforeId` (the end when null), judged on the
 * ids as displayed so a slot the user sees is the slot they get.
 */
export function MoveInOrder(displayedIds, movingIds, beforeId)
{
    const moving = new Set(movingIds);
    const rest = displayedIds.filter(id => !moving.has(id));
    const at = rest.indexOf(beforeId);
    const slot = at === NOT_FOUND
        ? rest.length
        : at;
    const moved = displayedIds.filter(id => moving.has(id));
    return [
        ...rest.slice(0, slot),
        ...moved,
        ...rest.slice(slot),
    ];
}

/** The gallery whose filter controls a content picks: its own, else the toolbar's gallery. */
export function ResetGalleryOf(contentId, galleryKey)
{
    const type = contentTypes.find(candidate => candidate.id === contentId);
    return type?.gallery ?? galleryKey;
}
