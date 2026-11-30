// The Weights tab settings in the page: the starting ones, the stored ones and the weights file.
// Changes are stored through StoreWeightSettings, so the draft keeps them.
import { state, StudioUi } from './studioState.js';
import { Clone } from './studioCore.js';
import { SaveDraft } from './draft.js';
import { WeightGroup } from './weightRows.js';
import {
    FallbackCategoryLabelKey,
    GroupLabelPrefix,
    NormalizeWeightSettings,
    StartingWeightSettings,
} from './weightSettings.js';
import { ValidateScoringConfig } from '../../../src/model/activeScoring.js';
import {
    ApplyScoringChanges,
    RefreshRestoredNaming,
    ScoringChanges,
} from '../weightsStaging.js';
import { Toast } from './toast.js';
import settingsConfig from './weightSettings.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { StableJson } from '../studioSaveFiles.js';

function groupCategories()
{
    return Object.values(WeightGroup).map((id) => ({
        id,
        label: StudioText(GroupLabelPrefix + id),
    }));
}

/** One category per weight group, named as the group filter names it, then the fallback. */
export function StartingStudioWeightSettings()
{
    return StartingWeightSettings(groupCategories(), StudioText(FallbackCategoryLabelKey));
}

export function CurrentWeightSettings()
{
    state.weightSettings ||= StartingStudioWeightSettings();
    return state.weightSettings;
}

/** True when the settings differ from the saved weights file's, else from the starting ones. */
export function WeightSettingsChanged()
{
    if (!state.weightSettings)
    {
        return false;
    }
    const baseline = StudioUi.studioSaveUi?.savedWeightSettings?.()
        ?? StartingStudioWeightSettings();
    return StableJson(state.weightSettings) !== StableJson(baseline);
}

/** Keeps new settings and saves the draft. */
export function StoreWeightSettings(settings)
{
    state.weightSettings = settings;
    SaveDraft({ autoName: false });
}

/** Settings from a draft or a saved file; a draft made before them gets the starting ones. */
export function RestoreWeightSettings(stored)
{
    state.weightSettings = NormalizeWeightSettings(stored, StartingStudioWeightSettings());
}

/** The weights file's data keys: the applied weights and the settings. */
export function ReadWeightsFile()
{
    const settings = CurrentWeightSettings();
    return {
        scoringChanges: ScoringChanges(state.repoScoring, state.scoring),
        categories: settings.categories,
        assignments: settings.assignments,
        defaults: settings.defaults,
    };
}

/** The game's weights with a saved file's changes over them, and how many were dropped. */
export function SavedScoring(scoringChanges)
{
    return ApplyScoringChanges(state.repoScoring, scoringChanges);
}

/** Takes a loaded weights file; weights the game cannot score with are left out. */
export function ApplyWeightsFile(data)
{
    const { scoring, dropped } = SavedScoring(data.scoringChanges);
    if (ValidateScoringConfig(scoring).length === 0)
    {
        state.scoring = RefreshRestoredNaming(Clone(scoring), state.repoScoring);
    }
    if (dropped > 0)
    {
        Toast(StudioText(settingsConfig.droppedChangesKey, { count: dropped }));
    }
    RestoreWeightSettings(data);
}
