// Scoring persistence: loading the repo config, the weight diff, exporting to the game or a
// download, importing a file, the studio's saved config, and Revert to the repo version.
import { contentBundle } from '../../../src/content/index.js';
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import { ValidateScoringConfig } from '../../../src/model/activeScoring.js';
import { STUDIO_SAVE_PATH } from '../weightsStaging.js';
import { JoinSavedConfig, MergeNameSets, SplitSavedConfig } from '../nameSets.js';
import { buildItemRoster } from '../itemStudio.js';
import { PATH_STORAGE_KEY, state, StudioUi } from './studioState.js';
import { Clone, EscapeHtml, studioCardOverrides } from './studioCore.js';
import { Toast } from './toast.js';
import { ArtLayersChanged, EditedCards, UpdateUndoButtons, WeightChangeCount } from './history.js';
import { DRAFT_STORAGE_KEY, WriteDraftNow } from './draft.js';
import { NextPaint, SetCardsLoading } from './loadingUi.js';
import { RenderNameSetsList, StoreNameSets } from './nameSetsUi.js';
import { SyncAllViews } from './views.js';
import { ClearPendingWeights, PendingWeightCount, StageWholeScoring } from './weightStaging.js';
import { RecomputeBaselineRanks, RenderRankShiftList } from './scoringRanks.js';
import { BuildCardList } from './studioCore.js';
import { isLocalServer } from './studioEnv.js';
import { CloseMenus } from './menus.js';
import { StudioText } from '../studioText.js';

export const GAME_SCORING_PATH = 'content/source/scoring.json';
// Weights toolbar buttons that need the local server (hidden in web mode).
export const WEIGHTS_REPO_BUTTON_IDS = Object.freeze([
    'btn-weights-save',
    'btn-weights-load-saved',
    'btn-weights-export-game',
    'btn-weights-accept-ranks',
]);
const SCORING_ENDPOINT = '/__studio/scoring';
const CONFIG_ENDPOINT = '/__studio/config';
const REPO_PATH_INPUT_ID = 'repo-path-input';
const PATH_STATUS_ID = 'path-status';
const DIFF_PREVIEW_LIMIT = 80;
const DOWNLOAD_NAME = 'scoring.json';
const URL_REVOKE_DELAY_MS = 1000;
const SUBCLASS_DECK_PREFIX = 'subclass-list.';
const JSON_HEADERS = Object.freeze({ 'Content-Type': 'application/json' });
const DRAFT_STATUS_ID = 'draft-status';
const ExportModalId = Object.freeze({
    modal: 'export-modal',
    path: 'export-modal-path',
    diff: 'export-modal-diff',
    naming: 'export-modal-naming',
});
const PersistText = Object.freeze({
    pathLoaded: 'weightsTab.persistence.pathLoaded',
    pathNew: 'weightsTab.persistence.pathNew',
    repoFileTip: 'weightsTab.persistence.repoFileTip',
    readFailed: 'weightsTab.persistence.readFailed',
    loadedToast: 'weightsTab.persistence.loadedToast',
    loadingCards: 'cardsTab.loading.title',
    readingRepo: 'weightsTab.persistence.readingRepo',
    preparingCards: 'menus.boot.cardsDetail',
    offline: 'weightsTab.persistence.offline',
    stagedNotIncluded: 'weightsTab.persistence.stagedNotIncluded',
    validationFailed: 'weightsTab.ranks.validationFailed',
    exportTarget: 'weightsTab.persistence.exportTarget',
    noDiff: 'weightsTab.persistence.noDiff',
    diffLine: 'weightsTab.persistence.diffLine',
    exported: 'weightsTab.persistence.exported',
    written: 'weightsTab.persistence.written',
    exportFailed: 'weightsTab.persistence.exportFailed',
    downloaded: 'weightsTab.persistence.downloaded',
    invalidJson: 'weightsTab.persistence.invalidJson',
    savedTo: 'weightsTab.persistence.savedTo',
    saveFailed: 'artTab.layerEdits.saveFailed',
    nothingSaved: 'weightsTab.persistence.nothingSaved',
    savedConfigName: 'weightsTab.persistence.savedConfigName',
    openSavedFailed: 'weightsTab.persistence.openSavedFailed',
    weightChanges: 'weightsTab.persistence.weightChanges',
    editedCards: 'weightsTab.persistence.editedCards',
    artChanged: 'weightsTab.persistence.artChanged',
    artUnchanged: 'weightsTab.persistence.artUnchanged',
    reverted: 'weightsTab.persistence.reverted',
    revertedOffline: 'weightsTab.persistence.revertedOffline',
});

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
            ? `${prefix}.${key}`
            : key;
        const left = before?.[key];
        const right = after?.[key];
        const bothObjects = left && right && typeof left === 'object' && typeof right === 'object';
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
            lines.push(StudioText(PersistText.diffLine, {
                path,
                before: JSON.stringify(left),
                after: JSON.stringify(right),
            }));
        }
    }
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
    if (decks && typeof decks === 'object')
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
    const pathKey = data.scoringExists
        ? PersistText.pathLoaded
        : PersistText.pathNew;
    const path = { path: data.scoringPath };
    document.getElementById(PATH_STATUS_ID).textContent = StudioText(pathKey, path);
    document.getElementById(DRAFT_STATUS_ID).title = StudioText(PersistText.repoFileTip, path);
}

async function readRepoConfig(customPath)
{
    const response = await fetch(
        `${CONFIG_ENDPOINT}?scoringPath=${encodeURIComponent(customPath)}`,
    );
    const data = await response.json();
    if (!data.ok)
    {
        throw new Error(data.error || StudioText(PersistText.readFailed));
    }
    applyRepoConfig(data);
    showRepoPath(data);
    RecomputeBaselineRanks();
    SyncAllViews();
    Toast(StudioText(PersistText.loadedToast, { path: data.scoringPath }));
}

export async function LoadFromRepo(customPath = state.repoPath)
{
    ClearPendingWeights();
    const loadingDetail = isLocalServer
        ? StudioText(PersistText.readingRepo)
        : StudioText(PersistText.preparingCards);
    SetCardsLoading(
        true,
        StudioText(PersistText.loadingCards),
        loadingDetail,
    );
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
        const status = StudioText(PersistText.offline, { message: err.message });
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
        ? StudioText(PersistText.stagedNotIncluded, { count })
        : '';
}

export function OpenExportDialog()
{
    const errors = ValidateScoringConfig(state.scoring);
    if (errors.length)
    {
        Toast(StudioText(PersistText.validationFailed, { error: errors[0] }));
        return;
    }
    const diff = BuildScoringDiff();
    const target = StudioText(PersistText.exportTarget, {
        path: ExportPath(),
        count: diff.length,
    });
    document.getElementById(ExportModalId.path).textContent = target;
    document.getElementById(ExportModalId.diff).textContent = diff.length
        ? diff.slice(0, DIFF_PREVIEW_LIMIT).join('\n')
        : StudioText(PersistText.noDiff);
    document.getElementById(ExportModalId.naming).textContent = StagedNotIncludedNote();
    RenderRankShiftList();
    document.getElementById(ExportModalId.modal).showModal();
}

function postScoring(body)
{
    return fetch(SCORING_ENDPOINT, {
        method: 'POST',
        headers: {
            ...JSON_HEADERS,
        },
        body: JSON.stringify(body),
    });
}

// Writes the applied scoring to a repo file and rebuilds the game's scoring, combat-power and Act
// tables.
export async function WriteScoringToGame(path, doneNote = StudioText(PersistText.exported))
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
        Toast(StudioText(PersistText.written, {
            note: doneNote,
            path: data.path,
            count: data.rebuilt.length,
        }));
        return true;
    }
    catch (err)
    {
        Toast(StudioText(PersistText.exportFailed, { message: err.message }));
        return false;
    }
}

export function DownloadScoringJson()
{
    const text = JSON.stringify(
        SplitSavedConfig(state.scoring).scoring,
        null,
        2,
    ) + '\n';
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), {
        href: url,
        download: DOWNLOAD_NAME,
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), URL_REVOKE_DELAY_MS);
    Toast(StudioText(PersistText.downloaded, { note: StagedNotIncludedNote() }));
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
        Toast(StudioText(PersistText.invalidJson, { message: err.message }));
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
        Toast(StudioText(PersistText.savedTo, {
            path: data.path,
            note: StagedNotIncludedNote(),
        }));
    }
    catch (err)
    {
        Toast(StudioText(PersistText.saveFailed, { message: err.message }));
    }
}

async function stageSavedConfig()
{
    const query = encodeURIComponent(STUDIO_SAVE_PATH);
    const response = await fetch(`${CONFIG_ENDPOINT}?scoringPath=${query}`);
    const data = await response.json();
    if (!data.ok)
    {
        throw new Error(data.error);
    }
    if (!data.scoringExists)
    {
        Toast(StudioText(PersistText.nothingSaved));
        return;
    }
    // The saved config carries the name sets beside the weights: the sets join the list, the
    // weights are staged.
    const saved = SplitSavedConfig(data.scoring);
    if (saved.nameSets.length)
    {
        state.nameSets = MergeNameSets(state.nameSets, saved.nameSets);
        StoreNameSets();
        RenderNameSetsList();
    }
    StageWholeScoring(saved.scoring, StudioText(PersistText.savedConfigName));
}

export async function OpenSavedConfig()
{
    try
    {
        await stageSavedConfig();
    }
    catch (err)
    {
        Toast(StudioText(PersistText.openSavedFailed, { message: err.message }));
    }
}

export function DiscardSummaryHtml()
{
    const weightChanges = WeightChangeCount();
    const cardsEdited = EditedCards().length;
    const lines = [
        StudioText(PersistText.weightChanges, { count: weightChanges }),
        StudioText(PersistText.editedCards, { count: cardsEdited }),
        ArtLayersChanged()
            ? StudioText(PersistText.artChanged)
            : StudioText(PersistText.artUnchanged),
    ];
    return `<ul>${lines.map((line) => `<li>${EscapeHtml(line)}</li>`).join('')}</ul>`;
}

// The edited content goes back to the authored cards, items, decks and an empty history.
function resetEditedContent()
{
    studioCardOverrides.clear();
    state.cards = BuildCardList();
    state.subclassCatalog = null;
    state.customDecks = state.customDecks.filter(deck =>
        !deck.id?.startsWith(SUBCLASS_DECK_PREFIX)
    );
    StudioUi.cardTemplatesUi?.revert();
    const roster = buildItemRoster(contentBundle);
    state.items = roster.items;
    state.itemRules = roster.rules;
    // syncAllViews keeps a still-valid active card or item and clears a removed one.
    state.undoStack = [];
    state.redoStack = [];
    UpdateUndoButtons();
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
    const revertedKey = reloaded
        ? PersistText.reverted
        : PersistText.revertedOffline;
    Toast(StudioText(revertedKey));
}
