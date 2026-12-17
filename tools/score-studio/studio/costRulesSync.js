// Keeps the Weights draft's cost switches synced with Game rules › Costs saves.
import config from './costRulesSync.json' with { type: 'json' };
import { state } from './studioState.js';
import { SyncAllViews } from './views.js';
import { SCORING_FILE_PATH } from './scoringFileEvent.js';
import { BindControls } from './kit/controlBinder.js';

const {
    costsSection,
    ruleKeys,
} = config;

/** Copies enabled and per from `saved` onto `target`; missing keys are removed. */
export function MergeCostRules(target, saved)
{
    const savedCosts = saved?.[costsSection] || {};
    for (const [cost, row] of Object.entries(target?.[costsSection] || {}))
    {
        for (const key of ruleKeys)
        {
            const value = savedCosts[cost]?.[key];
            if (value === undefined)
            {
                delete row[key];
                continue;
            }
            row[key] = value;
        }
    }
}

function applySavedScoring(event)
{
    MergeCostRules(state.scoring, event.detail);
    if (!Object.hasOwn(state.gameContent || {}, SCORING_FILE_PATH))
    {
        MergeCostRules(state.repoScoring, event.detail);
    }
    SyncAllViews();
}

/** Listens for the Game rules editor's scoring save, from costRulesSync.json's bindings. */
export function Wire()
{
    BindControls(
        config.bindings,
        { applySavedScoring },
        { ids: config },
    );
}
