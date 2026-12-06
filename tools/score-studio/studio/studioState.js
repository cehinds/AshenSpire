// Shared Score Studio state: the content being edited and the page's mutable UI handles.
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import {
    itemArtLayers as shippedItemArtLayers,
} from '../../../src/content/generated/itemArtLayers.js';
import { DEFAULT_NAME_SET_ID } from '../nameSets.js';
import { GalleryKind } from '../workingContext.js';
import { StudioText } from '../studioText.js';
import { StorageKeys } from './kit/storage.js';

export const PATH_STORAGE_KEY = StorageKeys.studioPath;
const DEFAULT_REPO_PATH = 'content/source/scoring.json';
const ART_LAYERS_VERSION = 1;
const DEFAULT_CARD_ART_LAYER = Object.freeze({
    id: 'layer-1',
    name: 'Fire Overlay',
    matchKind: 'tag',
    matchValue: 'school:fire',
    mode: 'stack',
    assetId: 'Z.effect.5',
    zIndex: 10,
    x: 50,
    y: 50,
    scale: 85,
    opacity: 35,
    blendMode: 'screen',
    enabled: true,
});
const DEFAULT_SANDBOX = Object.freeze({
    combat: null,
    classId: 'reaver',
    enemyId: 'wanderingSoldier',
    appliedScoring: null,
    customCardId: null,
    log: [],
});
const DEFAULT_AB_SLOTS = Object.freeze({
    A: null,
    B: null,
    activeLabel: StudioText('sandboxTab.slots.active'),
});

function defaultArtLayers()
{
    return {
        version: ART_LAYERS_VERSION,
        layers: [
            structuredClone(DEFAULT_CARD_ART_LAYER),
        ],
    };
}

// Data objects keep their names (tools/code-quality README); they are mutated, never reassigned.
export const state = {
    repoScoring: structuredClone(shippedScoring),
    scoring: structuredClone(shippedScoring),
    repoPath: localStorage.getItem(PATH_STORAGE_KEY) || DEFAULT_REPO_PATH,
    autosave: true,
    draftStorageFailed: false,
    // Staged weight edits, null when none; Apply replays pendingBase -> pendingScoring.
    pendingScoring: null,
    pendingBase: null,
    undoStack: [],
    redoStack: [],
    // Editable card definitions and derived faces; baselineRanks maps id -> rank under repoScoring.
    cards: [],
    baselineRanks: {},
    // Editable weapons, armours and relics, the relic rule table, shipped names and baseline ranks.
    items: [],
    itemRules: {},
    defaultItemNames: {},
    baselineItemRanks: {},
    selectedCardId: null,
    selectedItemKey: null,
    customClasses: [],
    customDecks: [],
    // Each gallery's dragged tile order (cards, items), used by the Custom sort.
    galleryOrder: {
        cards: [],
        items: [],
        decks: [],
        loadouts: [],
    },
    subclassCatalog: null,
    // The Weights tab's categories, row moves and defaults (weightSettings.js); set on first use.
    weightSettings: null,
    // Game rules files edited without the editor server, by repo path to file text.
    gameContent: {},
    // Feature values (effect:damage, tag:...) in the order they were last added.
    recentFeatures: [],
    // Game rules view layout kept with the workspace and its project: the file list width.
    gameRulesLayout: {},
    // The disk text each drafted file was taken from, so a save can tell the file changed since.
    gameContentBases: {},
    // The order of each inspector's Properties sections (sectionOrder.js), by container id.
    sectionOrder: {},
    selectedLayerIdx: 0,
    // 'cards' or 'items'.
    artTarget: 'cards',
    selectedItemLayerIdx: 0,
    viewMode: 'grid',
    artLayers: defaultArtLayers(),
    // Art layers as loaded from the repo or the built-in default; set in boot.
    repoArtLayers: null,
    itemArtLayers: structuredClone(shippedItemArtLayers),
    repoItemArtLayers: structuredClone(shippedItemArtLayers),
    abSlots: structuredClone(DEFAULT_AB_SLOTS),
    // Rename all: the repo's authored names (never overwritten) and the saved sets, newest first.
    defaultNameSet: null,
    nameSets: [],
    // Generate cards: the shipped Core ids, the measured Core shape, the modal's last settings.
    coreCardIds: [],
    coreShape: null,
    generatorSettings: null,
    // Card templates: the working list and the last stored copy (cardTemplatesUi.js).
    templates: [],
    savedTemplates: [],
    sandbox: structuredClone(DEFAULT_SANDBOX),
};

// Reassignable page handles; an imported binding cannot be reassigned, so they live here.
export const StudioUi = {
    draftTimer: null,
    draftPending: false,
    selectedNameSetId: DEFAULT_NAME_SET_ID,
    lastNamesFileLabel: '',
    workingContextReady: false,
    draftRestored: false,
    handoffDraft: null,
    addFeatureGroups: {},
    cardJsonDialog: null,
    artContextHold: false,
    studioToolsUi: null,
    cardTemplatesUi: null,
    cardTypeMigrationUi: null,
    subclassCatalogUi: null,
    studioSaveUi: null,
    cardSelectionUi: null,
    cardEditorDockUi: null,
    cardSaveButtonUi: null,
    deckListPanelUi: null,
    // The Cards and Items tabs set activeGallery, state.artTarget and the dock context together.
    activeGallery: GalleryKind.Cards,
    artGalleryFrame: null,
    sheetReturnCardId: null,
};
