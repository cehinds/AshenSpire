// Shows Game rules where the person chose: as a view of the Inspector, or as its own pane beside
// Properties, unfolded, wherever it is docked.
import config from './contentMenuActions.json' with { type: 'json' };
import layoutDefaults from '../config/layoutDefaults.json' with { type: 'json' };
import { RevealPane } from '../hosted/revealPane.js';
import { SetCurrentView } from '../inspector/inspectorState.js';
import { ClosePane } from '../panels/panelsActions.js';
import { NodeFoldKey } from '../panels/panelsContext.js';
import { PlacedPanel } from '../panels/panelsQueries.js';
import { GetPanels, SetFolded } from '../panels/panelsStore.js';
import { GameRulesInInspector } from '../settings/layoutDefaults.js';

const NOT_FOLDED = false;

// A floating or tabbed Game rules pane is put away first, so one view shows the rules. Only a
// pane the person floats from a dock menu stays floating.
function closeRulesPane()
{
    if (PlacedPanel(GetPanels(), config.panes.rules))
    {
        ClosePane(config.panes.rules);
    }
}

function revealInInspector()
{
    const { inspectorPane, inspectorView } = layoutDefaults;
    closeRulesPane();
    SetFolded(NodeFoldKey(inspectorPane), NOT_FOLDED);
    RevealPane(inspectorPane);
    SetCurrentView(inspectorView);
}

/** Unfolds and reveals Game rules in the Inspector or its own pane, as the setting says. */
/** True when opening this pane id should show Game rules in the Inspector instead. */
export function OpensInInspector(id)
{
    return id === config.panes.rules && GameRulesInInspector();
}

/** Shows Game rules where the person chose: the Inspector by default, else its own pane. */
export function RevealRulesPane()
{
    if (GameRulesInInspector())
    {
        revealInInspector();
        return;
    }
    SetFolded(NodeFoldKey(config.panes.rules), NOT_FOLDED);
    RevealPane(config.panes.rules);
}
