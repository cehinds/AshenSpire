// Restores the local draft over the loaded game content and the Studio's saved files: every part
// is checked first, and state changes only after. Saved or drafted cards merge by id.
import { state, StudioUi } from './studioState.js';
import { Clone } from './studioCore.js';
import { DRAFT_STORAGE_KEY } from './draft.js';
import { MarkCharactersSaved } from './workspace/character/characterSavedShapes.js';
import { StorageKeys } from './kit/storage.js';
import {
    DefaultProjectId,
    ProjectStorageNames,
} from '../projects/projectFormat.js';
import {
    ApplyRemovedItems,
    RemovedRecordsField,
    SetRemovedRecords,
} from './removedRecords.js';
import { AddProjectOwnedItems } from './projectOwnedItemsApply.js';
import { ReplaceLoadouts } from '../loadoutStore.js';
import { MigrateDecksIntoStore } from './deckItemMigrationApply.js';
import {
    DRAFT_STATUS_ID,
    IsDirty,
    RefreshDirtyStatus,
} from './history.js';
import { SyncAllViews } from './views.js';
import { MoveOldDrafts } from './draftAliases.js';
import {
    SyncCardTypesFromDraft,
    SyncCustomTagsFromDraft,
    SyncStancesFromDraft,
} from './gameRulesHost.js';
import { SyncFooterMarksFromDraft } from './footerMarksSync.js';
import { SyncCardViewsFromDraft } from './cardViewsSync.js';
import { SyncCardTextBoxFromDraft } from './cardTextBoxSync.js';
import { ValidateScoringConfig } from '../../../src/model/activeScoring.js';
import { RefreshRestoredNaming } from '../weightsStaging.js';
import { StudioText } from '../studioText.js';
import { RestoreWeightSettings } from './weightSettingsState.js';
import { RestoreSectionOrder } from './sectionOrder.js';

const RULE_CATEGORY = 'rule';
const NOTE_PREFIX = '$';
const SUBCLASS_CATALOG_KIND = 'ashenspire.subclassCatalog';
const RESTORED_DRAFT_TEXT = 'menus.boot.restoredDraft';
const OBJECT_TYPE = 'object';
const STRING_TYPE = 'string';

function listOr(value, fallback)
{
    return Array.isArray(value)
        ? value
        : fallback;
}

function isDraftCard(card)
{
    return card && typeof card === OBJECT_TYPE && !Array.isArray(card)
        && typeof card.id === STRING_TYPE && card.id;
}

function isValidScoring(scoring)
{
    return ValidateScoringConfig(scoring).length === 0;
}

// A draft saved before a category or upgrade tag existed takes the repo's rule for it.
function hydrateMissing(group, skip)
{
    for (const [key, rule] of Object.entries(state.repoScoring[group] || {}))
    {
        if (skip(key) || state.scoring[group]?.[key])
        {
            continue;
        }
        (state.scoring[group] ||= {})[key] = Clone(rule);
    }
}

function hydrateScoring(draft)
{
    // A draft saved before convention names takes the repo's naming tables.
    state.scoring = RefreshRestoredNaming(draft.scoring, state.repoScoring);
    hydrateMissing('categories', key => key === RULE_CATEGORY);
    hydrateMissing('upgradeTags', key => key[0] === NOTE_PREFIX);
    const repoBudgetCost = state.repoScoring.items?.attributeBudgetCost;
    const items = state.scoring.items;
    if (repoBudgetCost !== undefined && items && items.attributeBudgetCost === undefined)
    {
        items.attributeBudgetCost = repoBudgetCost;
    }
    const pending = draft.pendingScoring && draft.pendingBase;
    if (pending && isValidScoring(draft.pendingScoring))
    {
        state.pendingScoring = RefreshRestoredNaming(draft.pendingScoring, state.repoScoring);
        state.pendingBase = RefreshRestoredNaming(draft.pendingBase, state.repoScoring);
    }
}

function restoreLists(draft, draftArtLayers)
{
    if (draftArtLayers)
    {
        state.artLayers = draftArtLayers;
    }
    if (Array.isArray(draft.itemArtLayers?.layers))
    {
        state.itemArtLayers = draft.itemArtLayers;
    }
    if (Array.isArray(draft.customClasses))
    {
        state.customClasses = draft.customClasses;
    }
    if (draft.galleryOrder)
    {
        state.galleryOrder = draft.galleryOrder;
    }
    if (Array.isArray(draft.loadouts))
    {
        ReplaceLoadouts(draft.loadouts);
    }
    if (Array.isArray(draft.customDecks))
    {
        state.customDecks = MigrateDecksIntoStore(draft.customDecks);
    }
    if (Array.isArray(draft.characterOverrides))
    {
        state.characterOverrides = draft.characterOverrides;
        MarkCharactersSaved(draft.characterOverrides);
    }
    const catalog = draft.subclassCatalog;
    if (catalog?.kind === SUBCLASS_CATALOG_KIND && Array.isArray(catalog.lists))
    {
        state.subclassCatalog = catalog;
    }
}

// The default project is the game itself, so it never drops records, whatever a draft holds.
function isDefaultProject()
{
    const scope = DRAFT_STORAGE_KEY.slice(StorageKeys.draft.length);
    const activeId = localStorage.getItem(`${ProjectStorageNames.activeIdName}${scope}`);
    return !activeId || activeId === DefaultProjectId;
}

function restoreRemovedRecords(draft)
{
    SetRemovedRecords(isDefaultProject()
        ? null
        : draft[RemovedRecordsField]);
    ApplyRemovedItems();
}

function restoreItems(draft)
{
    for (const draftItem of listOr(draft.editedItems, []))
    {
        if (!draftItem?.key)
        {
            continue;
        }
        const index = state.items.findIndex(item => item.key === draftItem.key);
        if (index >= 0)
        {
            state.items[index] = draftItem;
        }
        else
        {
            state.items.unshift(draftItem);
        }
    }
}

async function applyDraft(draft)
{
    await StudioUi.studioSaveUi.reconcileDraft(draft);
    StudioUi.studioSaveUi.applySavedFiles({
        draftApplies: true,
        draft,
    });
    const draftArtLayers = Array.isArray(draft.artLayers?.layers)
        ? draft.artLayers
        : null;
    const draftCards = listOr(draft.customCards, []).filter(isDraftCard);
    hydrateScoring(draft);
    // A draft made before weight settings takes the saved file's, when there is one.
    RestoreWeightSettings(draft.weightSettings ?? StudioUi.studioSaveUi.savedWeightSettings());
    state.gameContent = draft.gameContent && typeof draft.gameContent === OBJECT_TYPE
        ? draft.gameContent
        : {};
    state.gameRulesLayout = draft.gameRulesLayout && typeof draft.gameRulesLayout === OBJECT_TYPE
        ? draft.gameRulesLayout
        : {};
    state.gameContentBases = draft.gameContentBases && typeof draft.gameContentBases === OBJECT_TYPE
        ? draft.gameContentBases
        : {};
    await MoveOldDrafts(state.gameContent, state.gameContentBases);
    SyncCustomTagsFromDraft();
    SyncStancesFromDraft();
    SyncCardTypesFromDraft();
    SyncFooterMarksFromDraft();
    SyncCardViewsFromDraft();
    SyncCardTextBoxFromDraft();
    state.recentFeatures = Array.isArray(draft.recentFeatures)
        ? draft.recentFeatures
        : [];
    RestoreSectionOrder(draft.sectionOrder);
    restoreLists(draft, draftArtLayers);
    StudioUi.cardTemplatesUi.restoreDraft(draft.templates);
    restoreItems(draft);
    restoreRemovedRecords(draft);
    AddProjectOwnedItems();
    if (draft.generatorSettings && typeof draft.generatorSettings === OBJECT_TYPE)
    {
        state.generatorSettings = draft.generatorSettings;
    }
    mergeStudioCards(draftCards, listOr(draft.removedCardIds, []));
    SyncAllViews();
    RefreshDirtyStatus();
    if (IsDirty() && !StudioUi.studioSaveUi.hasStatus())
    {
        document.getElementById(DRAFT_STATUS_ID).textContent = StudioText(RESTORED_DRAFT_TEXT);
    }
}

// Puts saved or drafted cards over the loaded list:
// removes the removed Core ids, then replaces by id or adds.
function mergeStudioCards(cards, removedCardIds)
{
    if (removedCardIds.length)
    {
        const removed = new Set(removedCardIds);
        state.cards = state.cards.filter((card) => !removed.has(card.id));
    }
    const addedCards = [];
    for (const studioCard of cards)
    {
        const index = state.cards.findIndex((card) => card.id === studioCard.id);
        if (index >= 0)
        {
            state.cards[index] = studioCard;
        }
        else
        {
            addedCards.push(studioCard);
        }
    }
    state.cards.unshift(...addedCards);
}

/** Restores a valid stored draft; true when it applied. A broken draft is ignored. */
export async function RestoreDraft()
{
    try
    {
        // A saved project whose draft could not be stored restores from memory.
        const draft = StudioUi.handoffDraft
            ?? JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || 'null');
        if (!draft?.scoring || !isValidScoring(draft.scoring))
        {
            return false;
        }
        await applyDraft(draft);
        return true;
    }
    catch
    {
        return false;
    }
}

export { mergeStudioCards as MergeStudioCards };
