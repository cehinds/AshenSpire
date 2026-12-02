// Keeps the Weights draft's cost switches (enabled, per) equal to the ones Game rules saved.
// Game rules › Costs is their one authority; the Weights rows only show them.
import { state } from './studioState.js';
import { SyncAllViews } from './views.js';
import { SCORING_FILE_SAVED_EVENT } from './scoringFileEvent.js';

const COSTS_SECTION = 'costs';
const RULE_KEYS = Object.freeze([
    'enabled',
    'per',
]);

/** Copies each cost's enabled and per from `saved` onto `target`; a key `saved` lacks is removed. */
export function MergeCostRules(target, saved)
{
    const savedCosts = saved?.[COSTS_SECTION] || {};
    for (const [cost, row] of Object.entries(target?.[COSTS_SECTION] || {}))
    {
        for (const key of RULE_KEYS)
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
    MergeCostRules(state.repoScoring, event.detail);
    SyncAllViews();
}

/** Listens for the Game content editor's scoring save. */
export function Wire()
{
    document.addEventListener(SCORING_FILE_SAVED_EVENT, applySavedScoring);
}
