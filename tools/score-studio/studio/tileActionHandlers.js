// What each tile menu action and each tile drop does to the Studio. Registered once at boot
// with the tile kit; the kit itself knows nothing about decks, loadouts, cards or equipment.
// The actions live in tileRecordActions.js, tileListActions.js and tileJsonActions.js.
import handlerConfig from './tileActionHandlers.json' with { type: 'json' };
import { AttachTileContextMenu, SetTileActionHandler } from './kit/tileActions.js';
import {
    deleteTile,
    duplicateTile,
    editTile,
    setActiveTile,
} from './tileRecordActions.js';
import {
    addToDeckAction,
    addToListAction,
    addToLoadoutAction,
    mergeListsAction,
    reorderAction,
} from './tileListActions.js';
import { copyJsonAction, exportJsonAction } from './tileJsonActions.js';
import { OpenAdjustArtModal } from './boxArt/boxArtAdjustModal.js';
import {
    ClearBoxArt,
    OpenUseArtForMenu,
    SetBoxArtFromDrop,
} from './boxArt/boxArtActions.js';

const {
    actions,
} = handlerConfig;

/** Registers every tile action and lets a right-click on a tile open the tile menu. */
export function Wire()
{
    const handlers = {
        [actions.edit]: editTile,
        [actions.duplicate]: duplicateTile,
        [actions.setActive]: setActiveTile,
        [actions.addToDeck]: addToDeckAction,
        [actions.addToLoadout]: addToLoadoutAction,
        [actions.useArtFor]: OpenUseArtForMenu,
        [actions.adjustArt]: OpenAdjustArtModal,
        [actions.clearArt]: ClearBoxArt,
        [actions.setBoxArt]: SetBoxArtFromDrop,
        [actions.copyJson]: copyJsonAction,
        [actions.exportJson]: exportJsonAction,
        [actions.delete]: deleteTile,
        [actions.reorder]: reorderAction,
        [actions.addToList]: addToListAction,
        [actions.mergeLists]: mergeListsAction,
    };
    for (const [name, handler] of Object.entries(handlers))
    {
        SetTileActionHandler(name, handler);
    }
    AttachTileContextMenu(document);
}
