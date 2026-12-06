// Rename all turns Auto-name on for every card, after an optional saved name set.
// Restore names puts back Default names or a saved set.
// Sets stay in the studio, never in an Export.
import {
    ApplyNameSet,
    CaptureNameSet,
    DEFAULT_NAME_SET_ID,
    DefaultNameSetLabel,
    MergeNameSets,
    NameSetFile,
    NameSetFileName,
    ParseNameSetFile,
    SortedNameSets,
    TurnOnAutoNames,
    ValidNameSets,
} from '../nameSets.js';
import { NamingConfigOfFile } from '../namingPoolEdits.js';
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import { state, StudioUi } from './studioState.js';
import { Clone, EscapeHtml } from './studioCore.js';
import { ApplyWeightEdit, ShownScoring } from './weightStaging.js';
import { RenderWeights } from './weightsPanel.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAutoNames } from './naming.js';
import { CloseMenus } from './menus.js';
import { RenderInspector } from './inspector.js';
import { RenderCardsGrid } from './cardGallery.js';
import { WireStudioModule } from './studioModuleLoader.js';
import { StudioText } from '../studioText.js';
import nameSetsTable from './nameSetsUi.json' with { type: 'json' };
import {
    ById,
    KeyName,
    MaybeById,
} from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import { StorageKeys } from './kit/storage.js';

// Saved name sets, kept apart from the draft so they survive a clean or exported draft.
const NAME_SETS_STORAGE_KEY = StorageKeys.nameSets;
const EMPTY_SETS_JSON = '[]';
const NAMES_FILE_TYPE = 'application/json';
const JSON_INDENT = 2;
const OBJECT_URL_REVOKE_DELAY_MS = 1000;
const SAVE_CHOICE = 'save';
const SKIP_CHOICE = 'skip';
const NAME_SET_INPUT_NAME = 'name-set';
const DELETE_SET_SELECTOR = '[data-name-set-delete]';
const POOL_GENERATOR_MODULE = 'poolGenerator';
const LINK_TAG = 'a';
const CHECKED_ATTRIBUTE = 'checked';
const NameSetClass = Object.freeze({
    row: 'name-set-row',
    delete: 'name-set-delete',
});
const NameSetActions = Object.freeze({
    saveNames,
    openSaveNamesAs: openSaveNamesAsDialog,
    finishSaveNames: finishSaveNamesDialog,
    closeOnEnter,
    loadNames: loadNamesFile,
    openRenameAll: openRenameAllDialog,
    finishRenameAll: finishRenameAllDialog,
    selectNameSet,
    deleteNameSet: deleteClickedNameSet,
    restoreNameSet: restoreSelectedNameSet,
});
const ElementId = Object.freeze(nameSetsTable.elementIds);
const nameSetBindings = nameSetsTable.bindings;
const NameSetText = Object.freeze({
    storageFull: 'cardsTab.nameSets.storageFull',
    allAutoNamed: 'cardsTab.nameSets.allAutoNamed',
    autoNameOn: 'cardsTab.nameSets.autoNameOn',
    restored: 'cardsTab.nameSets.restored',
    alreadyRestored: 'cardsTab.nameSets.alreadyRestored',
    saved: 'cardsTab.nameSets.saved',
    loadFailed: 'cardsTab.nameSets.loadFailed',
    loaded: 'cardsTab.nameSets.loaded',
    moreSets: 'cardsTab.nameSets.moreSets',
    deleteLabel: 'cardsTab.nameSets.deleteLabel',
    deleteTip: 'cardsTab.nameSets.deleteTip',
    deleteIcon: 'cardsTab.nameSets.deleteIcon',
});

function nameSetById(id)
{
    if (id === DEFAULT_NAME_SET_ID)
    {
        return state.defaultNameSet;
    }
    return state.nameSets.find(set => set.id === id) || null;
}

function deleteButtonHtml(set)
{
    if (set.id === DEFAULT_NAME_SET_ID)
    {
        return '';
    }
    const id = EscapeHtml(set.id);
    const label = EscapeHtml(StudioText(NameSetText.deleteLabel, { label: set.label }));
    const tip = EscapeHtml(StudioText(NameSetText.deleteTip));
    const icon = EscapeHtml(StudioText(NameSetText.deleteIcon));
    return `<button type="button" class="${NameSetClass.delete}" data-name-set-delete="${id}" `
        + `title="${tip}" aria-label="${label}">${icon}</button>`;
}

function nameSetRowHtml(set)
{
    const id = EscapeHtml(set.id);
    const checked = set.id === StudioUi.selectedNameSetId
        ? CHECKED_ATTRIBUTE
        : '';
    const radio = `<input type="radio" name="${NAME_SET_INPUT_NAME}" value="${id}" ${checked} />`;
    return `<label class="${NameSetClass.row}">${radio}<span>${EscapeHtml(set.label)}</span>`
        + `${deleteButtonHtml(set)}</label>`;
}

function showRenamedCards()
{
    RenderCardsGrid();
    RenderInspector();
}

function renameAll()
{
    PushHistory();
    const count = TurnOnAutoNames(state.cards);
    SyncAutoNames({
        render: false,
    });
    showRenamedCards();
    SaveDraft();
    Toast(
        count
            ? StudioText(NameSetText.autoNameOn, { count })
            : StudioText(NameSetText.allAutoNamed),
    );
}

function openNamedDialog(
    dialogId,
    labelId,
    label,
)
{
    const dialog = ById(dialogId);
    ById(labelId).value = label;
    dialog.returnValue = '';
    dialog.showModal();
}

function openRenameAllDialog()
{
    openNamedDialog(
        ElementId.renameAllModal,
        ElementId.renameAllSetName,
        DefaultNameSetLabel(),
    );
}

function finishRenameAllDialog()
{
    const choice = ById(ElementId.renameAllModal).returnValue;
    if (choice !== SAVE_CHOICE && choice !== SKIP_CHOICE)
    {
        return;
    }
    if (choice === SAVE_CHOICE)
    {
        const set = CaptureNameSet(state.cards, ById(ElementId.renameAllSetName).value);
        state.nameSets = SortedNameSets([
            set,
            ...state.nameSets,
        ]);
        StoreNameSets();
        RenderNameSetsList();
    }
    renameAll();
}

function restoreSelectedNameSet()
{
    const set = nameSetById(StudioUi.selectedNameSetId);
    if (!set)
    {
        return;
    }
    PushHistory();
    const count = ApplyNameSet(state.cards, set);
    showRenamedCards();
    SaveDraft({
        autoName: false,
    });
    CloseMenus();
    const tokens = {
        label: set.label,
        count,
    };
    Toast(
        count
            ? StudioText(NameSetText.restored, tokens)
            : StudioText(NameSetText.alreadyRestored, tokens),
    );
}

function deleteNameSet(id)
{
    state.nameSets = state.nameSets.filter(set => set.id !== id);
    StoreNameSets();
    RenderNameSetsList();
}

// Save names reuses the last file name; Save as asks for one. Both add the names to Restore names.
function downloadNameSet(set)
{
    const json = JSON.stringify(
        NameSetFile(set, ShownScoring().naming || shippedScoring.naming),
        null,
        JSON_INDENT,
    ) + '\n';
    const blob = new Blob([json], {
        type: NAMES_FILE_TYPE,
    });
    const url = URL.createObjectURL(blob);
    const fileName = NameSetFileName(set.label);
    Object.assign(document.createElement(LINK_TAG), {
        href: url,
        download: fileName,
    }).click();
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_REVOKE_DELAY_MS);
    return fileName;
}

function saveNamesAs(label)
{
    const set = CaptureNameSet(state.cards, label);
    StudioUi.lastNamesFileLabel = set.label;
    // Saving under a name already in the list replaces that set, so repeated Saves keep one entry.
    const otherSets = state.nameSets.filter(other => other.label !== set.label);
    state.nameSets = SortedNameSets([
        set,
        ...otherSets,
    ]);
    StoreNameSets();
    RenderNameSetsList();
    const fileName = downloadNameSet(set);
    Toast(StudioText(NameSetText.saved, {
        label: set.label,
        fileName,
    }));
}

function saveNames()
{
    if (!StudioUi.lastNamesFileLabel)
    {
        openSaveNamesAsDialog();
        return;
    }
    saveNamesAs(StudioUi.lastNamesFileLabel);
}

function openSaveNamesAsDialog()
{
    const label = StudioUi.lastNamesFileLabel || DefaultNameSetLabel();
    openNamedDialog(
        ElementId.saveNamesModal,
        ElementId.saveNamesLabel,
        label,
    );
}

// A naming config in the file is staged like a Weights edit; Apply renames auto-named cards.
function stageLoadedNaming(data)
{
    const naming = NamingConfigOfFile(data);
    if (!naming)
    {
        return;
    }
    ApplyWeightEdit(() =>
    {
        state.scoring.naming = Clone(naming);
    });
    RenderWeights();
}

async function readNameSetsFile(file)
{
    try
    {
        const data = JSON.parse(await file.text());
        const sets = ParseNameSetFile(data);
        stageLoadedNaming(data);
        return sets;
    }
    catch (error)
    {
        Toast(StudioText(NameSetText.loadFailed, { message: error.message }));
        return null;
    }
}

function applyLoadedSets(sets)
{
    state.nameSets = MergeNameSets(state.nameSets, sets);
    StoreNameSets();
    const set = sets[0];
    StudioUi.selectedNameSetId = set.id;
    StudioUi.lastNamesFileLabel = set.label;
    RenderNameSetsList();
    PushHistory();
    const count = ApplyNameSet(state.cards, set);
    showRenamedCards();
    SaveDraft({
        autoName: false,
    });
    const more = sets.length > 1
        ? StudioText(NameSetText.moreSets, { count: sets.length - 1 })
        : '';
    Toast(StudioText(NameSetText.loaded, {
        label: set.label,
        count,
        more,
    }));
}

async function loadNamesFile(event)
{
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file)
    {
        return;
    }
    const sets = await readNameSetsFile(file);
    if (!sets)
    {
        return;
    }
    applyLoadedSets(sets);
}

// Enter in a dialog's name field saves (the form's first button is Cancel).
function closeOnEnter(event, dialogKey)
{
    if (event.key !== KeyName.Enter)
    {
        return;
    }
    event.preventDefault();
    ById(ElementId[dialogKey]).close(SAVE_CHOICE);
}

function finishSaveNamesDialog()
{
    if (ById(ElementId.saveNamesModal).returnValue === SAVE_CHOICE)
    {
        saveNamesAs(ById(ElementId.saveNamesLabel).value);
    }
}

function selectNameSet(event)
{
    if (event.target.name === NAME_SET_INPUT_NAME)
    {
        StudioUi.selectedNameSetId = event.target.value;
    }
}

function deleteClickedNameSet(event)
{
    const remove = event.target.closest(DELETE_SET_SELECTOR);
    if (!remove)
    {
        return;
    }
    event.preventDefault();
    deleteNameSet(remove.dataset.nameSetDelete);
}

// Reads the saved name sets from browser storage, newest first; a broken store reads as none.
export function LoadStoredNameSets()
{
    try
    {
        const stored = JSON.parse(localStorage.getItem(NAME_SETS_STORAGE_KEY) || EMPTY_SETS_JSON);
        state.nameSets = SortedNameSets(ValidNameSets(stored));
    }
    catch
    {
        state.nameSets = [];
    }
}

// Keeps the saved name sets in browser storage.
export function StoreNameSets()
{
    try
    {
        localStorage.setItem(NAME_SETS_STORAGE_KEY, JSON.stringify(state.nameSets));
    }
    catch
    {
        Toast(StudioText(NameSetText.storageFull));
    }
}

// Draws the Restore names list: Default names, then the saved sets.
export function RenderNameSetsList()
{
    const list = MaybeById(ElementId.restoreList);
    if (!list)
    {
        return;
    }
    if (!nameSetById(StudioUi.selectedNameSetId))
    {
        StudioUi.selectedNameSetId = DEFAULT_NAME_SET_ID;
    }
    const sets = [
        state.defaultNameSet,
        ...state.nameSets,
    ].filter(Boolean);
    list.innerHTML = sets.map(nameSetRowHtml).join('');
}

// Wires Save names, Load names, Rename all, Generate cards and Restore names.
export function Wire()
{
    const options = { ids: ElementId };
    BindControls(
        nameSetBindings.beforePoolGenerator,
        NameSetActions,
        options,
    );
    WireStudioModule(POOL_GENERATOR_MODULE);
    BindControls(
        nameSetBindings.afterPoolGenerator,
        NameSetActions,
        options,
    );
    RenderNameSetsList();
}
