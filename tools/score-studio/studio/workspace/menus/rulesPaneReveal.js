// Shows Game rules where the person chose: as a view of the Inspector, or as its own pane beside
// Properties, unfolded, wherever it is docked.
import config from './contentMenuActions.json' with { type: 'json' };
import layoutDefaults from '../config/layoutDefaults.json' with { type: 'json' };
import { RevealPane } from '../hosted/revealPane.js';
import { SetCurrentView } from '../inspector/inspectorState.js';
import { NodeFoldKey } from '../panels/panelsContext.js';
import { PlacedPanel } from '../panels/panelsQueries.js';
import { GetPanels, SetFolded } from '../panels/panelsStore.js';
import { GameRulesInInspector } from '../settings/layoutDefaults.js';

const NOT_FOLDED = false;

// A Game rules pane the person already has open keeps showing it, so the Inspector view does
// not ask them to look elsewhere.
function showsInInspector()
{
    return GameRulesInInspector() && !PlacedPanel(GetPanels(), config.panes.rules);
}

function revealInInspector()
{
    const { inspectorPane, inspectorView } = layoutDefaults;
    SetFolded(NodeFoldKey(inspectorPane), NOT_FOLDED);
    RevealPane(inspectorPane);
    SetCurrentView(inspectorView);
}

/** Unfolds and reveals Game rules in the Inspector or its own pane, as the setting says. */
export function RevealRulesPane()
{
    if (showsInInspector())
    {
        revealInInspector();
        return;
    }
    SetFolded(NodeFoldKey(config.panes.rules), NOT_FOLDED);
    RevealPane(config.panes.rules);
}
