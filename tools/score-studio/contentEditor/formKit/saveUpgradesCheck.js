// The `saveUpgrades` field check: the Saves section shows each old-run policy problem on its field.
// The words come from the policy file's problemWords.
import {
    SaveUpgradeProblemText,
    SaveUpgradeProblems,
} from '../../../../src/model/saveUpgradeRules.js';
import { RegisterFieldCheck } from './fieldChecks.js';

export const SAVE_UPGRADES_CHECK = 'saveUpgrades';

RegisterFieldCheck(SAVE_UPGRADES_CHECK, (entryValue) =>
{
    return SaveUpgradeProblems(entryValue).map((found) =>
    {
        return {
            path: found.path,
            message: SaveUpgradeProblemText(entryValue, found),
        };
    });
});
