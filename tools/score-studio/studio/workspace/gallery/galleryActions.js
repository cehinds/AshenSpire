// What the gallery's controls do in Studio, one table per kind of control: action id to the
// Studio function. A control whose action is missing here is shown disabled, never faked.
import surface from '../documents/documents.json' with { type: 'json' };
import copies from '../instances/instance.json' with { type: 'json' };
import { PanelSession } from '../instances/storage.js';
import gallery from '../config/galleryConfig.js';
import keys from '../config/keys.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CreateLoadout } from '../../../loadoutStore.js';
import { SelectStudioCard, SelectStudioItem } from '../../cardGallery.js';
import { RunTileAction } from '../../kit/tileActions.js';
import { state, StudioUi } from '../../studioState.js';
import { RevealDeployPaneWindow } from '../deploy/deployReveal.js';
import { DeployPaneState, RedrawDeployNow } from '../deploy/deployState.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import {
    DeferBrowse,
    InspectorPin,
    InspectorTarget,
    NotifyInspectorChange,
    PendingSelection,
    SelectForEdit,
    SetCurrentView,
    SetInspectorPin,
    ShowInspectedRecord,
} from '../inspector/inspectorState.js';
import { PinPolicy } from '../inspector/propertyLayoutModel.js';
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { FindRecord } from '../kinds/kindRecords.js';
import { RefreshGalleryHighlight, RequestGalleryRedraw } from './galleryRedraw.js';
import { WorkspaceToast } from '../kit/toast.js';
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
    RefreshGalleryHighlight(entry.kind);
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

/** Selects a gallery row, deferring the editor switch while Properties is pinned. */
export function SelectEntry(entry)
{
    const previous = PendingSelection() ?? InspectorTarget();
    if (DeferBrowse(entry))
    {
        RefreshGalleryHighlight(previous.kind);
        if (previous.kind !== entry.kind)
        {
            RefreshGalleryHighlight(entry.kind);
        }
        return;
    }
    (SelectActions[entry.kind] ?? inspectRecord)(entry);
    if (previous && previous.kind !== entry.kind)
    {
        RefreshGalleryHighlight(previous.kind);
        RefreshGalleryHighlight(entry.kind);
    }
}

function exists({ kind, id })
{
    if (kind === kinds.card)
    {
        return state.cards.some(card => card.id === id);
    }
    if (kind === kinds.item)
    {
        return state.items.some(item => item.key === id);
    }
    return Boolean(FindRecord(kind, id));
}

function lockFeedback(text)
{
    WorkspaceToast(text, null, { coalesceKey: inspector.header.parts.lock });
}

/** Locks Properties on its current target, or resumes following the gallery. */
export function ToggleInspectorLock(name)
{
    const locked = InspectorPin();
    const pending = PendingSelection();
    SetInspectorPin(locked ? null : InspectorTarget());
    if (pending && exists(pending))
    {
        SelectEntry(pending);
    }
    NotifyInspectorChange();
    RequestGalleryRedraw();
    lockFeedback(locked ? layout.words.follow : layout.words.locked + layout.space + name);
}

/** Explicit Edit always reveals its target, even across object types or a lock. */
export function EditEntry(entry)
{
    const { wasLocked, changed } = SelectForEdit(
        entry,
        SelectEntry,
        PinPolicy() === layout.pin.retarget,
    );
    if (changed)
    {
        const name = entry.name ?? entry.id;
        lockFeedback(InspectorPin()
            ? layout.words.retarget + layout.space + name
            : StudioText(inspector.header.followMessage, { name }));
    }
    SetCurrentView(inspector.views.default);
    if (wasLocked)
    {
        RequestGalleryRedraw();
    }
    RevealPane(inspector.ids.properties);
}

/** Following a list reference opens its contents in Deploy. */
export function OpenEntry(entry)
{
    (OpenActions[entry.kind] ?? EditEntry)(entry);
}

/** Open a record draft or, for specialist editors, the native panel for this one record. */
export async function EditEntryTab(entry)
{
    if (surface.editableKinds.includes(entry.kind))
    {
        const { OpenObjectDocument } = await import('../inspector/objectDocument.js');
        return OpenObjectDocument(entry);
    }
    return OpenEntryCopy(entry);
}

/** Middle-click always leaves existing documents and the main selection intact. */
export async function OpenEntryCopy(entry)
{
    if (PanelSession)
    {
        return EditEntry(entry);
    }
    const { OpenPanelCopy } = await import('../instances/instance.js');
    return OpenPanelCopy({
        name: entry.name,
        pane: copies.defaults.inspector,
        selected: { kind: entry.kind, id: entry.id },
    });
}

/** Display the references without changing selection. */
export async function ShowEntryReferences(entry, tile)
{
    const { FindRecordReferences } = await import('../nav/navReferences.js');
    return FindRecordReferences(entry.kind, entry.id, tile);
}
