// Run shows the game where the workspace has it: the Playtest pane when it is open (or opened in
// its home place by config), else the Inspector's Play view. Then the game frame reloads there.
import deployTopbar from '../../deployTopbar.json' with { type: 'json' };
import { ReloadPlayView, WithoutInitialPlayLoad } from '../../playView.js';
import topbar from '../config/topbar.json' with { type: 'json' };
import { RevealPane } from '../hosted/revealPane.js';
import { SetCurrentView } from '../inspector/inspectorState.js';
import { RenderPanelsNow } from '../panels/panelsSchedule.js';
import { PlacedPanel } from '../panels/panelsQueries.js';
import { GetPanels } from '../panels/panelsStore.js';

const { runPlaces } = topbar;
const PLAY_VIEW = deployTopbar.views.play;

function playtestShowsGame()
{
    return runPlaces.openWhenClosed || PlacedPanel(GetPanels(), runPlaces.pane);
}

// Puts the game where Run shows it: the Playtest pane when it is used, else the Play view.
function revealGameHost()
{
    if (!playtestShowsGame())
    {
        SetCurrentView(PLAY_VIEW);
        return;
    }
    RevealPane(runPlaces.pane);
    RenderPanelsNow();
}

/** Reveals where the game is shown and reloads it there so it reads the current build. */
export function ShowGame()
{
    WithoutInitialPlayLoad(revealGameHost);
    ReloadPlayView();
}
