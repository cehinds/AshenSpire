// Staged weight edits change only the pending copy, so nothing rescores or redraws until Apply.
// Apply is one undo step; Discard drops the pending copy.
import { ValidateScoringConfig } from '../../../src/model/activeScoring.js';
import {
    MergePendingScoring,
    RefreshRestoredNaming,
    ScoringDiffPaths,
} from '../weightsStaging.js';
import { MergeNameSets, SplitSavedConfig } from '../nameSets.js';
import { state } from './studioState.js';
import { Clone } from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory, RefreshDirtyStatus } from './history.js';
import { SaveDraft } from './draft.js';
import { RenderNameSetsList, StoreNameSets } from './nameSetsUi.js';
import { ComputeShiftCount } from './cardGallery.js';
import { SyncAllViews } from './views.js';
import { RenderWeights } from './weightsPanel.js';
import { StudioText } from '../studioText.js';
import { DomSelectors, FillConfigTemplate } from './kit/studioConfig.js';

const APPLY_BUTTON_ID = 'btn-weights-apply';
const DISCARD_BUTTON_ID = 'btn-weights-discard';
const ACCEPT_RANKS_BUTTON_ID = 'btn-weights-accept-ranks';
const WEIGHTS_TAB = 'weights';
const WEIGHTS_TAB_SELECTOR = FillConfigTemplate(DomSelectors.workspaceTab, { tab: WEIGHTS_TAB });
const ERROR_SEPARATOR = ' ';
const StagingText = Object.freeze({
    apply: 'weightsTab.actions.apply',
    applyCount: 'weightsTab.staging.applyCount',
    cannotApply: 'weightsTab.staging.cannotApply',
    applied: 'weightsTab.staging.applied',
    discarded: 'weightsTab.staging.discarded',
    staged: 'weightsTab.staging.staged',
    acceptBlocked: 'weightsTab.staging.applyFirst',
    acceptReady: 'weightsTab.actions.acceptRanksTip',
});

// Runs fn with state.scoring swapped for another config, so the rows' setters write into it.
export function WithScoring(scoring, fn)
{
    const applied = state.scoring;
    state.scoring = scoring;
    try
    {
        return fn();
    }
    finally
    {
        state.scoring = applied;
    }
}

// The config Apply would produce (the staged differences replayed on the applied one), or null.
export function StagedScoring()
{
    return state.pendingScoring && state.pendingBase
        ? MergePendingScoring(
            state.scoring,
            state.pendingBase,
            state.pendingScoring,
        )
        : null;
}

// The config the Weights rows show: the staged one, else the applied one.
export function ShownScoring()
{
    return StagedScoring() || state.scoring;
}

export function PendingWeightCount()
{
    const staged = StagedScoring();
    return staged
        ? ScoringDiffPaths(state.scoring, staged).length
        : 0;
}

export function ClearPendingWeights()
{
    state.pendingScoring = null;
    state.pendingBase = null;
}

export function ApplyWeightEdit(apply)
{
    // Rebase on the applied config as it is now, since an undo or A/B load may have changed it.
    state.pendingScoring = StagedScoring() || Clone(state.scoring);
    state.pendingBase = Clone(state.scoring);
    WithScoring(state.pendingScoring, apply);
    UpdateWeightsToolbar();
    SaveDraft({ autoName: false });
}

export function ApplyPendingWeights()
{
    const staged = StagedScoring();
    if (!staged)
    {
        return;
    }
    const count = ScoringDiffPaths(state.scoring, staged).length;
    const errors = ValidateScoringConfig(staged);
    if (errors.length)
    {
        Toast(StudioText(StagingText.cannotApply, { error: errors[0] }));
        return;
    }
    PushHistory();
    state.scoring = staged;
    ClearPendingWeights();
    SyncAllViews();
    SaveDraft();
    const shifted = ComputeShiftCount();
    Toast(StudioText(StagingText.applied, {
        count,
        shifted,
    }));
}

export function DiscardPendingWeights()
{
    if (!state.pendingScoring)
    {
        return;
    }
    ClearPendingWeights();
    RenderWeights({ shifts: false });
    SaveDraft({ autoName: false });
    Toast(StudioText(StagingText.discarded));
}

// Stages a whole scoring config (an imported file or the saved one) for review.
// Apply makes it live.
export function StageWholeScoring(incoming, sourceName)
{
    // A studio config carries name sets beside the weights, and they join the name set list.
    // They never reach the weights, so Apply and Export cannot write them to the game.
    const { scoring, nameSets } = SplitSavedConfig(incoming);
    if (nameSets.length)
    {
        state.nameSets = MergeNameSets(state.nameSets, nameSets);
        StoreNameSets();
        RenderNameSetsList();
    }
    const errors = ValidateScoringConfig(scoring);
    if (errors.length)
    {
        throw new Error(errors.join(ERROR_SEPARATOR));
    }
    // A config saved before convention names gets the repo's naming tables instead of old ones.
    state.pendingScoring = RefreshRestoredNaming(Clone(scoring), state.repoScoring);
    state.pendingBase = Clone(state.scoring);
    document.querySelector(WEIGHTS_TAB_SELECTOR)?.click();
    RenderWeights({ shifts: false });
    SaveDraft({ autoName: false });
    Toast(StudioText(StagingText.staged, {
        source: sourceName,
        count: PendingWeightCount(),
    }));
}

export function UpdateWeightsToolbar()
{
    const apply = document.getElementById(APPLY_BUTTON_ID);
    if (!apply)
    {
        return;
    }
    const count = PendingWeightCount();
    apply.textContent = count
        ? StudioText(StagingText.applyCount, { count })
        : StudioText(StagingText.apply);
    apply.disabled = count === 0;
    document.getElementById(DISCARD_BUTTON_ID).disabled = !state.pendingScoring;
    const accept = document.getElementById(ACCEPT_RANKS_BUTTON_ID);
    accept.disabled = count > 0;
    accept.title = count > 0
        ? StudioText(StagingText.acceptBlocked)
        : StudioText(StagingText.acceptReady);
    RefreshDirtyStatus();
}
