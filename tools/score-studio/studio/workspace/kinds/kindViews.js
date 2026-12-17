// What the gallery, explorer and tile menus read of the kinds, in the shapes their configs had
// when each kind was listed by hand. Pure: each function takes the kinds, so a test can feed
// fixtures.
import { Kinds } from './kindRegistry.js';

const PICKER_SLOT = 'picker';
const NO_SEARCH_KEY = undefined;

function sortedBy(kinds, slot)
{
    return [...kinds].sort((first, second) => first.order[slot] - second.order[slot]);
}

function byKind(kinds, valueOf)
{
    return Object.fromEntries(kinds.map(kind => [kind.id, valueOf(kind)]));
}

function pickerType(kind)
{
    const { tile } = kind;
    const type = {
        id: tile.contentId,
        labelKey: tile.typeKey,
        gallery: tile.gallery,
        tileKind: kind.id,
    };
    if (tile.searchKey !== NO_SEARCH_KEY)
    {
        type.searchPlaceholderKey = tile.searchKey;
    }
    return type;
}

/** The type picker's choices after the All choice, in picker order. */
export function PickerContentTypes(kinds = Kinds())
{
    return sortedBy(kinds, PICKER_SLOT).map(pickerType);
}

/** The gallery config's kind lists: ids, section order, custom order keys, New and faces. */
export function GalleryKindLists(kinds = Kinds())
{
    const inOrder = [...kinds];
    const orderKeyed = kinds.filter(kind => kind.tile.orderKey);
    const galleried = kinds.filter(kind => kind.tile.gallery);
    return {
        kinds: byKind(kinds, kind => kind.id),
        kindOrder: inOrder.map(kind => kind.id),
        orderKeys: Object.fromEntries(orderKeyed.map(kind => [kind.id, kind.tile.orderKey])),
        newTiles: byKind(kinds, kind => kind.actions.new),
        sizedKinds: inOrder.filter(kind => kind.tile.sized).map(kind => kind.id),
        faceKinds: inOrder.filter(kind => kind.tile.face).map(kind => kind.id),
        galleryKinds: Object.fromEntries(galleried.map(kind => [kind.tile.gallery, kind.id])),
    };
}

/** The explorer config's record kinds, their folders and the folders that start folded. */
export function ExplorerKindLists(kinds = Kinds())
{
    return {
        kinds: byKind(kinds, kind => kind.id),
        folders: byKind(kinds, kind => kind.explorer.folder),
        foldedByDefault: kinds.filter(kind => kind.explorer.folded)
            .map(kind => kind.explorer.folder),
    };
}

/** The tile menu entries of each kind, in the kind file's order. */
export function TileMenuKinds(kinds = Kinds())
{
    return byKind(kinds, kind => ({ entries: [...kind.actions.menu] }));
}

/** The gallery section pane of each kind: { id, feature, home }, id being prefix plus the kind. */
export function SectionPanes(sectionPrefix, kinds = Kinds())
{
    return kinds.map(kind => (
        {
            id: `${sectionPrefix}${kind.id}`,
            feature: kind.pane.feature,
            home: kind.pane.home,
        }
    ));
}

/** The ids of the kinds the gallery filter lists, in section order. */
export function FilterKindIds(kinds = Kinds())
{
    return kinds.map(kind => kind.id);
}
