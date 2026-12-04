// What the gallery's controls do in Studio, one table per kind of control: action id to the
// Studio function. A control whose action is missing here is shown disabled, never faked.
import deployConfig from '../config/deploy.json' with { type: 'json' };
import gallery from '../config/gallery.json' with { type: 'json' };
import keys from '../config/keys.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CreateLoadout } from '../../../loadoutStore.js';
import { SelectStudioCard, SelectStudioItem } from '../../cardGallery.js';
import { RunTileAction } from '../../kit/tileActions.js';
import { StudioUi } from '../../studioState.js';
import { RevealDeployPaneWindow } from '../deploy/deployReveal.js';
import { DeployPaneState, RedrawDeployNow } from '../deploy/deployState.js';
import { SetCurrentView } from '../inspector/inspectorState.js';

const { kinds, selectors } = gallery;
const EDIT_ACTION = 'edit';
const NEW_DECK_UI = 'deckFileUi';
const NEW_DECK_METHOD = 'OpenNew';

function editListTile(entry)
{
    RunTileAction(
        EDIT_ACTION,
        {
            kind: entry.kind,
            id: entry.id,
            ids: [entry.id],
        },
    );
}

function deployRowSelector(id)
{
    const keyName = deployConfig.attributes.keyData;
    return `${deployConfig.rowSelector}[data-${keyName}="${CSS.escape(id)}"]`;
}

function revealDeployRow(id)
{
    RevealDeployPaneWindow();
    DeployPaneState().openIds.add(id);
    RedrawDeployNow();
    document.querySelector(deployRowSelector(id))?.scrollIntoView({ block: 'nearest' });
}

// A deck or loadout opens the mockup's way: its Deploy row unfolds and the D view shows lists.
function openListTile(entry)
{
    editListTile(entry);
    revealDeployRow(entry.id);
    SetCurrentView(keys.openList.viewId);
}

/** Makes a row the one Studio edits: a card or equipment is selected, a list is opened. */
export const SelectActions = Object.freeze({
    [kinds.card]: entry => SelectStudioCard(entry.id),
    [kinds.item]: entry => SelectStudioItem(entry.id),
    [kinds.deck]: openListTile,
    [kinds.loadout]: openListTile,
});

/** The Studio functions the + New tiles and the New menu call. */
export const NewActions = Object.freeze({
    newCard: () => document.querySelector(selectors.newCardButton).click(),
    newDeck: () => StudioUi[NEW_DECK_UI]?.[NEW_DECK_METHOD]?.(),
    newLoadout: () => CreateLoadout({ name: StudioText('workspaceGallery.new.loadoutName') }),
});

/** Selects a row through its kind's action. */
export function SelectEntry(entry)
{
    SelectActions[entry.kind](entry);
}
