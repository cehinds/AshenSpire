// Keeps the item list in step with the project's own equipment (projectOwnedItems.js): run after a
// draft restores and whenever the views sync, and it changes nothing while the files are the same.
import config from './projectOwnedItems.json' with { type: 'json' };
import {
    ContentKey,
    ProjectOwnedItemEntries,
} from './projectOwnedItems.js';
import { state } from './studioState.js';

let appliedKey = null;

/** Puts the project's own equipment into the item list, replacing what an earlier call added. */
export function AddProjectOwnedItems()
{
    const content = state.gameContent ?? {};
    const key = ContentKey(content);
    const entries = ProjectOwnedItemEntries(content);
    const listed = state.items.some((item) => item[config.ownedFlag]);
    if (key === appliedKey && (listed || entries.length === 0))
    {
        return;
    }
    appliedKey = key;
    const kept = state.items.filter((item) => !item[config.ownedFlag]);
    const present = new Set(kept.map((item) => item.key));
    const added = entries.filter((entry) => !present.has(entry.key));
    state.items = [
        ...kept,
        ...added.map((entry) => structuredClone(entry)),
    ];
}
