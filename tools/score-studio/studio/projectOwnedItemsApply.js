// Keeps the item list in step with the project's own equipment (projectOwnedItems.js): run after a
// draft restores and whenever the views sync. The entries are memoized, so a repeat is cheap.
import config from './projectOwnedItems.json' with { type: 'json' };
import {
    CarryOwnedGear,
    ProjectOwnedItemEntries,
    WithoutListed,
} from './projectOwnedItems.js';
import { ApplyRemovedItems } from './removedRecords.js';
import { state } from './studioState.js';

/** Lists the project's own equipment and gives the listed items the triggers it authors. */
export function AddProjectOwnedItems()
{
    const entries = ProjectOwnedItemEntries(state.gameContent ?? {});
    const kept = state.items.filter((item) => !item[config.ownedFlag]);
    const added = WithoutListed(entries, kept);
    CarryOwnedGear(entries, kept);
    state.items = [
        ...kept,
        ...added.map((entry) => structuredClone(entry)),
    ];
    ApplyRemovedItems();
}
