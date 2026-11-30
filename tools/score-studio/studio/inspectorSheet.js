// The inspector sheet on narrow screens: the card inspector shown over the gallery, and Back,
// which returns to the card it was opened from. Wire() adds Back's listener.
import { state, StudioUi } from './studioState.js';
import { SelectedCardDef } from './cardEdit.js';
import sheetTable from './inspectorSheet.json' with { type: 'json' };
import { BindControls } from './kit/controlBinder.js';

const OPEN_CLASS = 'inspector-open';
const TITLE_ID = 'inspector-sheet-title';
const INSPECTOR_ID = 'card-inspector';
const BACK_ID = sheetTable.buttonIds.back;
const TILE_SELECTOR = '.studio-card-tile';
const CENTRED = Object.freeze({ block: 'center' });
const NO_SCROLL = Object.freeze({ preventScroll: true });

function returnTile()
{
    const cardId = StudioUi.sheetReturnCardId;
    if (!cardId)
    {
        return cardId;
    }
    return document.querySelector(`${TILE_SELECTOR}[data-card-id="${CSS.escape(cardId)}"]`);
}

/** Whether the inspector sheet is showing, for Escape. */
export function IsInspectorSheetOpen()
{
    return document.body.classList.contains(OPEN_CLASS);
}

/** Shows the selected card's inspector as a sheet and focuses Back. */
export function OpenInspectorSheet()
{
    StudioUi.sheetReturnCardId = state.selectedCardId;
    const def = SelectedCardDef();
    document.getElementById(TITLE_ID).textContent = def?.name || '';
    document.body.classList.add(OPEN_CLASS);
    document.getElementById(INSPECTOR_ID).scrollTop = 0;
    document.getElementById(BACK_ID).focus();
}

/** Hides the sheet and brings the card it was opened from back into view. */
export function CloseInspectorSheet()
{
    document.body.classList.remove(OPEN_CLASS);
    const tile = returnTile();
    if (tile)
    {
        tile.scrollIntoView(CENTRED);
        tile.focus(NO_SCROLL);
    }
}

/** Back closes the sheet, from inspectorSheet.json's bindings. */
export function Wire()
{
    BindControls(
        sheetTable.bindings,
        { close: CloseInspectorSheet },
        { ids: sheetTable.buttonIds },
    );
}
