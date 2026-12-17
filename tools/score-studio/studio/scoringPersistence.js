// Scoring persistence: loading the repo config, the weight diff, export, import and download.
// It also keeps the studio's saved config and reverts to the repo version.
import { ApplyRemovedItems } from './removedRecords.js';
import persistConfig from './scoringPersistence.json' with { type: 'json' };
import { contentBundle } from '../../../src/content/index.js';
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import { ValidateScoringConfig } from '../../../src/model/activeScoring.js';
import { STUDIO_SAVE_PATH } from '../weightsStaging.js';
import {
    JoinSavedConfig,
    MergeNameSets,
    SplitSavedConfig,
} from '../nameSets.js';
import { buildItemRoster } from '../itemStudio.js';
import {
    PATH_STORAGE_KEY,
    state,
    StudioUi,
} from './studioState.js';
import {
    BuildCardList,
    Clone,
    EscapeHtml,
    studioCardOverrides,
} from './studioCore.js';
import {
    ArtLayersChanged,
    EditedCards,
    GameContentCount,
    UpdateUndoButtons,
    WeightChangeCount,
} from './history.js';
import { DRAFT_STORAGE_KEY, WriteDraftNow } from './draft.js';
import { NextPaint, SetCardsLoading } from './loadingUi.js';
import { RenderNameSetsList, StoreNameSets } from './nameSetsUi.js';
import { SyncAllViews } from './views.js';
import {
    ClearPendingWeights,
    PendingWeightCount,
    StageWholeScoring,
} from './weightStaging.js';
import { RecomputeBaselineRanks, RenderRankShiftList } from './scoringRanks.js';
import { isLocalServer } from './studioEnv.js';
import { CloseMenus } from './menus.js';
import { LoadShippedLoadouts } from '../loadoutStore.js';
import {
    Notify,
    TextGroup,
} from './kit/text.js';
import { StudioSettings } from './kit/studioConfig.js';

export const GAME_SCORING_PATH = persistConfig.gameScoringPath;
const SCORING_ENDPOINT = persistConfig.endpoints.scoring;
const CONFIG_ENDPOINT = persistConfig.endpoints.config;
const SCORING_PATH_QUERY = persistConfig.scoringPathQuery;
const REPO_PATH_INPUT_ID = persistConfig.ids.repoPathInput;
const PATH_STATUS_ID = persistConfig.ids.pathStatus;
const DRAFT_STATUS_ID = persistConfig.ids.draftStatus;
const DIFF_PREVIEW_LIMIT = StudioSettings.limits.diffPreviewLines;
const DOWNLOAD_NAME = persistConfig.downloadName;
const URL_REVOKE_DELAY_MS = persistConfig.urlRevokeDelayMs;
const SUBCLASS_DECK_PREFIX = persistConfig.subclassDeckPrefix;
const JSON_TYPE = persistConfig.jsonType;
const JSON_HEADERS = Object.freeze({
    [persistConfig.contentTypeHeader]: JSON_TYPE,
});
const OBJECT_TYPE = persistConfig.objectType;
const PATH_SEPARATOR = persistConfig.pathSeparator;
const LINE_BREAK = persistConfig.lineBreak;
const POST_METHOD = persistConfig.postMethod;
const LINK_ELEMENT = persistConfig.linkElement;
const JSON_INDENT = persistConfig.jsonIndent;
const ExportModalId = Object.freeze(persistConfig.exportModalIds);
const persistText = TextGroup(persistConfig.textGroups.persistence);
const loadingText = TextGroup(persistConfig.textGroups.loading);
const bootText = TextGroup(persistConfig.textGroups.boot);
const ranksText = TextGroup(persistConfig.textGroups.ranks);
const layerEditsText = TextGroup(persistConfig.textGroups.layerEdits);

function diffWalk(
    lines,
    before,
    after,
    prefix,
)
{
    const keys = new Set([
        ...Object.keys(before || {}),
        ...Object.keys(after || {}),
    ]);
    for (const key of keys)
    {
        const path = prefix
            ? `${prefix}${PATH_SEPARATOR}${key}`
            : key;
        const left = before?.[key];
        const right = after?.[key];
        const bothObjects = left && right && typeof left === OBJECT_TYPE
            && typeof right === OBJECT_TYPE;
        if (bothObjects && !Array.isArray(left))
        {
            diffWalk(
                lines,
                left,
                right,
                path,
            );
        }
        else if (JSON.stringify(left) !== JSON.stringify(right))
        {
            lines.push(persistText.diffLine({
                path,
                before: JSON.stringify(left),
                after: JSON.stringify(right),
            }));
        }
    }
}

function loadShippedScoring()
{
    state.repoScoring = Clone(shippedScoring);
    state.scoring = Clone(shippedScoring);
    RecomputeBaselineRanks();
    SyncAllViews();
}

function applyRepoConfig(data)
{
    if (data.scoring)
    {
        state.repoScoring = Clone(data.scoring);
        state.scoring = Clone(data.scoring);
    }
    if (data.artLayers?.layers)
    {
        state.artLayers = Clone(data.artLayers);
        state.repoArtLayers = Clone(data.artLayers);
    }
    if (data.itemArtLayers?.layers)
    {
        state.itemArtLayers = Clone(data.itemArtLayers);
        state.repoItemArtLayers = Clone(data.itemArtLayers);
    }
    const decks = data.customDecks;
    if (decks && typeof decks === OBJECT_TYPE)
    {
        if (Array.isArray(decks.customClasses))
        {
            state.customClasses = Clone(decks.customClasses);
        }
        if (Array.isArray(decks.customDecks))
        {
            state.customDecks = Clone(decks.customDecks);
        }
    }
}

function showRepoPath(data)
{
    state.repoPath = data.scoringPath;
    localStorage.setItem(PATH_STORAGE_KEY, state.repoPath);
    document.getElementById(REPO_PATH_INPUT_ID).value = state.repoPath;
    const pathEntry = data.scoringExists
        ? persistText.pathLoaded
        : persistText.pathNew;
    const path = { path: data.scoringPath };
    document.getElementById(PATH_STATUS_ID).textContent = pathEntry(path);
    document.getElementById(DRAFT_STATUS_ID).title = persistText.repoFileTip(path);
}

async function readRepoConfig(customPath)
{
    const response = await fetch(
        `${CONFIG_ENDPOINT}${SCORING_PATH_QUERY}${encodeURIComponent(customPath)}`,
    );
    const data = await response.json();
    if (!data.ok)
    {
        throw new Error(data.error || persistText.readFailed());
    }
    applyRepoConfig(data);
    showRepoPath(data);
    RecomputeBaselineRanks();
    SyncAllViews();
    Notify(persistText.loadedToast, { path: data.scoringPath });
}

function postScoring(body)
{
    return fetch(SCORING_ENDPOINT, {
        method: POST_METHOD,
        headers: {
            ...JSON_HEADERS,
        },
        body: JSON.stringify(body),
    });
}

async function stageSavedConfig()
{
    const query = encodeURIComponent(STUDIO_SAVE_PATH);
    const response = await fetch(`${CONFIG_ENDPOINT}${SCORING_PATH_QUERY}${query}`);
    const data = await response.json();
    if (!data.ok)
    {
        throw new Error(data.error);
    }
    if (!data.scoringExists)
    {
        Notify(persistText.nothingSaved);
        return;
    }
    // The saved config's name sets join the list, and its weights are staged.
    const saved = SplitSavedConfig(data.scoring);
    if (saved.nameSets.length)
    {
        state.nameSets = MergeNameSets(state.nameSets, saved.nameSets);
        StoreNameSets();
        RenderNameSetsList();
    }
    StageWholeScoring(saved.scoring, persistText.savedConfigName());
}

// The edited content goes back to the authored cards, items, decks and an empty history.
function resetEditedContent()
{
    studioCardOverrides.clear();
    state.gameContent = {};
    state.gameContentBases = {};
    state.cards = BuildCardList();
    state.subclassCatalog = null;
    state.customDecks = state.customDecks.filter(deck =>
        !deck.id?.startsWith(SUBCLASS_DECK_PREFIX)
    );
    StudioUi.cardTemplatesUi?.revert();
    const roster = buildItemRoster(contentBundle);
    state.items = roster.items;
    ApplyRemovedItems();
    state.itemRules = roster.rules;
    // syncAllViews keeps a still-valid active card or item and clears a removed one.
    state.undoStack = [];
    state.redoStack = [];
    UpdateUndoButtons();
}

export function BuildScoringDiff()
{
    const lines = [];
    diffWalk(
        lines,
        state.repoScoring,
        state.scoring,
        '',
    );
    return lines;
}

export async function LoadFromRepo(customPath = state.repoPath)
{
    ClearPendingWeights();
    const loadingDetail = isLocalServer
        ? persistText.readingRepo()
        : bootText.cardsDetail();
    SetCardsLoading(
        true,
        loadingText.title(),
        loadingDetail,
    );
    await LoadShippedLoadouts(fetch, { fromSource: isLocalServer });
    if (!isLocalServer)
    {
        await NextPaint();
        loadShippedScoring();
        return true;
    }
    try
    {
        await readRepoConfig(customPath);
        return true;
    }
    catch (err)
    {
        const status = persistText.offline({ message: err.message });
        document.getElementById(PATH_STATUS_ID).textContent = status;
        // Still show the shipped scoring so the studio works without the local server.
        RecomputeBaselineRanks();
        SyncAllViews();
        return false;
    }
}

export function ExportPath()
{
    return document.getElementById(REPO_PATH_INPUT_ID).value.trim() || GAME_SCORING_PATH;
}

// A note for exports and saves: they carry the applied weights, never the staged ones.
export function StagedNotIncludedNote()
{
    const count = PendingWeightCount();
    return count
        ? persistText.stagedNotIncluded({ count })
        : '';
}

export function OpenExportDialog()
{
    const errors = ValidateScoringConfig(state.scoring);
    if (errors.length)
    {
        Notify(ranksText.validationFailed, { error: errors[0] });
        return;
    }
    const diff = BuildScoringDiff();
    const target = persistText.exportTarget({
        path: ExportPath(),
        count: diff.length,
    });
    document.getElementById(ExportModalId.path).textContent = target;
    document.getElementById(ExportModalId.diff).textContent = diff.length
        ? diff.slice(0, DIFF_PREVIEW_LIMIT).join(LINE_BREAK)
        : persistText.noDiff();
    document.getElementById(ExportModalId.naming).textContent = StagedNotIncludedNote();
    RenderRankShiftList();
    document.getElementById(ExportModalId.modal).showModal();
}

// Writes the applied scoring to a repo file and rebuilds the game's scoring and Act tables.
export async function WriteScoringToGame(path, doneNote = persistText.exported())
{
    try
    {
        const response = await postScoring({
            path,
            scoring: SplitSavedConfig(state.scoring).scoring,
            rebuild: true,
        });
        const data = await response.json();
        if (!data.ok)
        {
            throw new Error(data.error);
        }
        state.repoScoring = Clone(state.scoring);
        RecomputeBaselineRanks();
        SyncAllViews();
        WriteDraftNow();
        Notify(persistText.written, {
            note: doneNote,
            path: data.path,
            count: data.rebuilt.length,
        });
        return true;
    }
    catch (err)
    {
        Notify(persistText.exportFailed, { message: err.message });
        return false;
    }
}

export function DownloadScoringJson()
{
    const text = JSON.stringify(
        SplitSavedConfig(state.scoring).scoring,
        null,
        JSON_INDENT,
    ) + LINE_BREAK;
    const blob = new Blob([text], { type: JSON_TYPE });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement(LINK_ELEMENT), {
        href: url,
        download: DOWNLOAD_NAME,
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), URL_REVOKE_DELAY_MS);
    Notify(persistText.downloaded, { note: StagedNotIncludedNote() });
}

// An imported file is staged, not applied: the owner reviews it in the Weights tab, then Applies.
export async function ImportScoringFile(event)
{
    CloseMenus();
    const file = event.target.files?.[0];
    if (!file)
    {
        return;
    }
    try
    {
        StageWholeScoring(JSON.parse(await file.text()), file.name);
    }
    catch (err)
    {
        Notify(persistText.invalidJson, { message: err.message });
    }
    event.target.value = '';
}

// Save keeps the applied weights as the studio's own config, apart from the game's scoring.json.
export async function SaveStudioConfig()
{
    try
    {
        const response = await postScoring({
            path: STUDIO_SAVE_PATH,
            scoring: JoinSavedConfig(state.scoring, state.nameSets),
            rebuild: false,
        });
        const data = await response.json();
        if (!data.ok)
        {
            throw new Error(data.error);
        }
        Notify(persistText.savedTo, {
            path: data.path,
            note: StagedNotIncludedNote(),
        });
    }
    catch (err)
    {
        Notify(layerEditsText.saveFailed, { message: err.message });
    }
}

export async function OpenSavedConfig()
{
    try
    {
        await stageSavedConfig();
    }
    catch (err)
    {
        Notify(persistText.openSavedFailed, { message: err.message });
    }
}

export function DiscardSummaryHtml()
{
    const weightChanges = WeightChangeCount();
    const cardsEdited = EditedCards().length;
    const lines = [
        persistText.weightChanges({ count: weightChanges }),
        persistText.editedCards({ count: cardsEdited }),
        persistText.gameRulesEdited({ count: GameContentCount() }),
        ArtLayersChanged()
            ? persistText.artChanged()
            : persistText.artUnchanged(),
    ];
    return `<ul>${lines.map((line) => `<li>${EscapeHtml(line)}</li>`).join('')}</ul>`;
}

export async function RevertToRepo()
{
    clearTimeout(StudioUi.draftTimer);
    try
    {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
    catch
    {
        // Storage unavailable.
    }
    resetEditedContent();
    // Revert to the last loaded repo copy first, so a failed reload (server offline) still reverts.
    state.scoring = Clone(state.repoScoring);
    state.artLayers = Clone(state.repoArtLayers);
    state.itemArtLayers = Clone(state.repoItemArtLayers);
    const reloaded = await LoadFromRepo(state.repoPath);
    state.artLayers = Clone(state.repoArtLayers);
    state.itemArtLayers = Clone(state.repoItemArtLayers);
    SyncAllViews();
    // Keeps the revert as a draft when it differs from the Studio save files; refreshes status.
    WriteDraftNow();
    const revertedEntry = reloaded
        ? persistText.reverted
        : persistText.revertedOffline;
    Notify(revertedEntry);
}
