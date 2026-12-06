// Starts the workspace gallery: what makes it draw again (Studio's events, the old renderers'
// requests, a docked section pane's body) and what its right-click opens. Safe to call twice.
import gallery from '../config/galleryConfig.js';
import { OnLoadoutsChanged } from '../../../loadoutStore.js';
import { StudioUi } from '../../studioState.js';
import { OnGallerySelectionChanged } from '../../gallerySelection.js';
import { CreateCoalescedRender } from '../../kit/coalescedRender.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { KindOfSection } from '../panels/panelsShared.js';
import {
    ConfigureGallery,
    FillSectionHost,
    MarkCurrentTiles,
    RedrawGallery,
} from './galleryGrid.js';
import { NewActions } from './galleryActions.js';
import { ApplyGalleryLayout } from './galleryLayout.js';
import { SetGalleryRedrawer, SetGallerySelectedHandler } from './galleryRedraw.js';
import { RestoreShownTypes } from './galleryShownMemory.js';
import { InstallTileContextMenu } from './galleryTileMenu.js';

const REDRAWING_EVENTS = [StudioEventNames.history, StudioEventNames.content];
const PANEL_CLASS = 'c-panel';
let installed = false;

function fillDockedSection(body, id)
{
    const kind = KindOfSection(id);
    if (kind && body.classList.contains(PANEL_CLASS) && kind in gallery.kinds)
    {
        FillSectionHost(body, kind);
    }
}

/** Makes the gallery draw from Studio's data and follow its changes. */
export function InstallGallery()
{
    if (installed)
    {
        return;
    }
    installed = true;
    StudioUi.recordUi = { NewClass: NewActions.newClass };
    ConfigureGallery({ applyLayout: ApplyGalleryLayout });
    const redraw = CreateCoalescedRender(RedrawGallery);
    SetGalleryRedrawer(redraw.Request);
    SetGallerySelectedHandler(MarkCurrentTiles);
    REDRAWING_EVENTS.forEach(name => OnStudioEvent(name, redraw.Request));
    OnLoadoutsChanged(redraw.Request);
    OnGallerySelectionChanged(redraw.Request);
    OnPanelsHook(PanelsHooks.paneBodyDrawn, fillDockedSection);
    InstallTileContextMenu();
    RestoreShownTypes();
    redraw.Request();
}
