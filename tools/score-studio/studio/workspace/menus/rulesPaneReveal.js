// Shows the Game rules pane beside Properties, unfolded, wherever it is docked.
import config from './contentMenuActions.json' with { type: 'json' };
import { RevealPane } from '../hosted/revealPane.js';
import { NodeFoldKey } from '../panels/panelsContext.js';
import { SetFolded } from '../panels/panelsStore.js';

const NOT_FOLDED = false;

/** Unfolds and reveals the Game rules pane. */
export function RevealRulesPane()
{
    SetFolded(NodeFoldKey(config.panes.rules), NOT_FOLDED);
    RevealPane(config.panes.rules);
}
