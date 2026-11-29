// The `featureSaveStep` field check: a step Write step wrote that no longer matches the edit
// is a problem on `migrations`, so Save waits until the owner rewrites or removes it.
import { RegisterFieldCheck } from '../formKit/fieldChecks.js';

export const SAVE_STEP_CHECK = 'featureSaveStep';

const sectionCheckers = new Map();

// `checkEntry(entryKey)` gives the field problems of the section's entry with that key.
export function RegisterSaveStepChecker(sectionId, checkEntry)
{
    sectionCheckers.set(sectionId, checkEntry);
}

RegisterFieldCheck(SAVE_STEP_CHECK, (entryValue, context) =>
{
    const checkEntry = sectionCheckers.get(context.sectionId);
    return checkEntry
        ? checkEntry(context.entryKey)
        : [];
});
