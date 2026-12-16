// What each key action of config/keys.json does: action id to the Studio or workspace function.
// An action returns false when it did nothing, so the key is left to the browser and the page.
import { CyclePane } from './focus.js';
import { DomEvent } from '../../kit/dom.js';
import search from '../desk/finder.json' with { type: 'json' };
import keyTable from '../config/keys.json' with { type: 'json' };
import { ApplyShownCodeEdits } from '../code/codeView.js';
import { SaveStudioFiles } from '../../menuBuilder.js';
import { SaveSelectedCardAs } from '../../paneActionHandlers.js';
import { NewActions } from '../gallery/galleryActions.js';
import { RedoChange, UndoChange } from '../gallery/rowBStudio.js';
import { CloseMenu, OpenMenuAnchor } from '../kit/menu.js';
import { ApplyWindowLayout } from '../menus/layoutActions.js';
import { CloseWellTabs, ReopenWellTab } from '../panels/panelsWellActions.js';
import { GalleryGroupId, GroupById } from '../panels/panelsModelWell.js';
import { Ids } from '../panels/panelsShared.js';
import { GetFlyout, GetPanels, GetSavedLayouts, SetFlyout } from '../panels/panelsStore.js';
import { RunChosenTarget } from '../topbar/runMenu.js';
import { StepPlayDebug, TogglePausePlayDebug } from '../../playDebug/playDebugChannel.js';
import { ExplorerKeyActions } from '../explorer/explorerKeys.js';
import {
    CopyInspectedJson,
    DeleteInspected,
    DuplicateInspected,
    FindReferencesInspected,
    GoToJsonInspected,
    PeekJsonInspected,
} from './keysInspected.js';

const FIRST_NUMBER = 1;
const NOT_DONE = false;
const DONE = true;

function save()
{
    SaveStudioFiles();
}

function pinToolbar()
{
    const pin = document.querySelector(keyTable.pinSelector);
    pin?.click();
    return Boolean(pin);
}

function applyLayout(number)
{
    const layout = GetSavedLayouts()[number - FIRST_NUMBER];
    if (!layout)
    {
        return NOT_DONE;
    }
    ApplyWindowLayout(layout);
    return DONE;
}

function closeWellTab()
{
    const panels = GetPanels();
    const active = GroupById(panels, GalleryGroupId(panels))?.active;
    if (!active || active === Ids.galleryTab)
    {
        return NOT_DONE;
    }
    CloseWellTabs([active]);
    return DONE;
}

// The debugger keys are taken even before the game connects, so the browser never gets them.
function pause()
{
    TogglePausePlayDebug();
    return DONE;
}

function step()
{
    StepPlayDebug();
    return DONE;
}

function closeOverlays()
{
    if (OpenMenuAnchor())
    {
        CloseMenu();
        return DONE;
    }
    const panel = document.activeElement?.closest?.(search.inspector);
    const filter = panel?.querySelector(search.filter);
    if (filter?.value)
    {
        filter.value = '';
        filter.dispatchEvent(new Event(DomEvent.Input));
        filter.focus();
        return DONE;
    }
    if (!GetFlyout().zone)
    {
        return NOT_DONE;
    }
    SetFlyout(null);
    return DONE;
}

// Keys whose Studio feature does not exist yet are taken and ignored, so the browser's own
// meaning (a reload on Shift+F5) does not fire.
function unwired()
{
    return DONE;
}

/** Action id to function(argument). The key table's every action id is a key here. */
export const KeyActions = Object.freeze({
    nextPane: () => CyclePane(1),
    previousPane: () => CyclePane(-1),
    quickActions: async () => (await import('../desk/desk.js')).ManageActions(),
    findObject: async () => (await import('../desk/desk.js')).OpenWorkspace(),
    findCommand: async () => (await import('../menus/toolFinder.js')).LaunchFinder(),
    reviewChanges: async () => (await import('../review/review.js')).OpenReview(),
    openShortcuts: async () => (await import('./editor.js')).OpenShortcuts(),
    applyCode: ApplyShownCodeEdits,
    save,
    saveAs: SaveSelectedCardAs,
    undo: UndoChange,
    redo: RedoChange,
    newCard: NewActions.newCard,
    run: RunChosenTarget,
    stop: unwired,
    pause,
    step,
    pinToolbar,
    applyLayout,
    closeWellTab,
    reopenWellTab: ReopenWellTab,
    closeOverlays,
    duplicateInspected: DuplicateInspected,
    deleteInspected: DeleteInspected,
    copyJsonInspected: CopyInspectedJson,
    goToJsonInspected: GoToJsonInspected,
    peekJsonInspected: PeekJsonInspected,
    findReferencesInspected: FindReferencesInspected,
    ...ExplorerKeyActions,
});
