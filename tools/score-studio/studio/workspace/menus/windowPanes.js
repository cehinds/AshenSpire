// The Window menu's panel rows: each pane with a check that shows when it is placed. Choosing
// one hides it, or brings it back where it sat, through the panels' own actions.
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    ClosePane,
    MovePane,
    Say,
} from '../panels/panelsActions.js';
import {
    IsNeverRendered,
    TitleOf,
} from '../panels/panelsContext.js';
import { HomeTarget } from '../panels/panelsModelMove.js';
import { AddToWell } from '../panels/panelsModelWell.js';
import { PlacedPanel } from '../panels/panelsQueries.js';
import { Ids } from '../panels/panelsShared.js';
import {
    GetPanels,
    MutatePanels,
} from '../panels/panelsStore.js';
import { CloseWellTabs } from '../panels/panelsWellActions.js';
import { OpensInInspector, RevealRulesPane } from './rulesPaneReveal.js';

const { glyphs } = topbar;
const PANE_TIP_KEY = 'workspaceTopbar.menus.window.paneTip';
const FIRST_SLOT = 0;

function toggleGallery(placed)
{
    if (placed)
    {
        CloseWellTabs([Ids.galleryTab]);
        return;
    }
    MutatePanels((panels) => AddToWell(panels, Ids.galleryTab, undefined, FIRST_SLOT));
}

/** Hides a placed pane, or puts a hidden one back at its home. */
export function TogglePane(id)
{
    const panels = GetPanels();
    const placed = PlacedPanel(panels, id);
    if (id === Ids.galleryTab)
    {
        toggleGallery(placed);
        return;
    }
    if (!placed && OpensInInspector(id))
    {
        RevealRulesPane();
        return;
    }
    if (!placed)
    {
        MovePane(id, HomeTarget(panels, id));
        return;
    }
    Say('hiddenFromWindow', { title: TitleOf(panels, id) });
    ClosePane(id);
}

/** The row of one pane (entry.arg is its id); null for a pane Studio has no feature for. */
export function PaneRow(entry)
{
    const id = entry.arg;
    if (id !== Ids.galleryTab && IsNeverRendered(id))
    {
        return null;
    }
    const panels = GetPanels();
    return {
        icon: PlacedPanel(panels, id)
            ? glyphs.checked
            : glyphs.unchecked,
        label: TitleOf(panels, id),
        tip: StudioText(PANE_TIP_KEY),
        run: () => TogglePane(id),
    };
}
