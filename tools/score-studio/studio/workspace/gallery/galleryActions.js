// What the gallery's controls do in Studio, one table per kind of control: action id to the
// Studio function. A control whose action is missing here is shown disabled, never faked.
import gallery from '../config/galleryConfig.js';
import keys from '../config/keys.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CreateLoadout } from '../../../loadoutStore.js';
import { SelectStudioCard, SelectStudioItem } from '../../cardGallery.js';
import { RunTileAction } from '../../kit/tileActions.js';
import { StudioUi } from '../../studioState.js';
import { RevealDeployPaneWindow } from '../deploy/deployReveal.js';
import { DeployPaneState, RedrawDeployNow } from '../deploy/deployState.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { SetCurrentView, ShowInspectedRecord } from '../inspector/inspectorState.js';
import { RevealPane } from '../hosted/revealPane.js';
import { CreateRecord } from '../kinds/kindActions.js';
import sections from '../../gallerySections.json' with { type: 'json' };
import { NewFromSection } from '../../newFromSection.js';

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
    return keys.openList.rowSelector.replace(keys.openList.idToken, CSS.escape(id));
}

function revealDeployRow(id)
{
    RevealDeployPaneWindow();
    DeployPaneState().openIds.add(id);
    RedrawDeployNow();
    document.querySelector(deployRowSelector(id))?.scrollIntoView(keys.openList.scroll);
}

// A deck or loadout opens the mockup's way: its Deploy row unfolds and the D view shows lists.
function openListTile(entry)
{
    editListTile(entry);
    revealDeployRow(entry.id);
    SetCurrentView(keys.openList.viewId);
}

// A click shows the record's details in Properties, which come to the front of the Inspector.
function inspectRecord(entry)
{
    ShowInspectedRecord(entry.kind, entry.id);
    RevealPane(inspector.ids.properties);
}

function newRecordOf(kind, base = {})
{
    const record = CreateRecord(kind, base);
    ShowInspectedRecord(kind, record.id);
}

/** Makes a row the one Studio edits: a card or equipment is selected, a record is inspected. */
export const SelectActions = Object.freeze({
    [kinds.card]: entry => SelectStudioCard(entry.id),
    [kinds.item]: entry => SelectStudioItem(entry.id),
    [kinds.deck]: inspectRecord,
    [kinds.loadout]: inspectRecord,
    [kinds.class]: inspectRecord,
});

// Edit opens what a list holds (a deck's cards, a loadout's gear); the rest is selected.
const OpenActions = Object.freeze({
    [kinds.deck]: openListTile,
    [kinds.loadout]: openListTile,
});

/** The Studio functions the + New tiles and the New menu call. */
export const NewActions = Object.freeze({
    newCard: () => document.querySelector(selectors.newCardButton).click(),
    newDeck: () => StudioUi[NEW_DECK_UI]?.[NEW_DECK_METHOD]?.(),
    newLoadout: (base = {}) => CreateLoadout({
        name: StudioText('workspaceGallery.new.loadoutName'),
        ...base,
    }),
    newClass: () => NewFromSection(sections.newClassSection),
    newCharacter: (base = {}) => newRecordOf(kinds.character, base),
});

/** Selects a row through its kind's action. */
export function SelectEntry(entry)
{
    (SelectActions[entry.kind] ?? inspectRecord)(entry);
}

/** Opens a row for editing: a list shows what it holds, any other row is selected. */
export function OpenEntry(entry)
{
    (OpenActions[entry.kind] ?? SelectActions[entry.kind] ?? inspectRecord)(entry);
}
