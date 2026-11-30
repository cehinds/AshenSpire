// Reads and stages one weight by its Weights row key ("costs:sp"), the same staged edit the
// Weights rows make, so the list, the pane rows and a field menu share one authority.
import {
    WeightEntryIn,
    WEIGHT_KEY_SEPARATOR,
} from './weightRows.js';
import { WeightGroupsShown } from './weightsPanel.js';
import { ApplyWeightEdit } from './weightStaging.js';
import { SyncWeightRows } from './weightRow.js';

function splitKey(weightKey)
{
    const at = weightKey.indexOf(WEIGHT_KEY_SEPARATOR);
    return {
        group: weightKey.slice(0, at),
        id: weightKey.slice(at + 1),
    };
}

/** The shown weight entry for a key, or undefined when the scoring has none. */
export function ShownWeightEntry(weightKey)
{
    const { group, id } = splitKey(weightKey);
    return WeightEntryIn(
        WeightGroupsShown().groups,
        group,
        id,
    );
}

/** Stages a change ({ value } and/or { multiply }) and redraws the rows for that weight. */
export function StageWeightChange(weightKey, change)
{
    const entry = ShownWeightEntry(weightKey);
    if (!entry)
    {
        return;
    }
    ApplyWeightEdit(() =>
    {
        if (change.multiply !== undefined && entry.mult)
        {
            entry.mult.set(change.multiply);
        }
        if (change.value !== undefined)
        {
            entry.set(change.value);
        }
    });
    SyncWeightRows(weightKey);
}
