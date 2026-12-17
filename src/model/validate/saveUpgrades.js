// src/model/validate/saveUpgrades.js: the old-run policy (balance.saveUpgrades) has a sound shape.
// The words come from the policy file's problemWords.

import { SaveUpgradeProblemText, SaveUpgradeProblems } from '../saveUpgradeRules.js';

const POLICY_PATH = 'balance.saveUpgrades';

export function SaveUpgradePolicyProblems(bundle, err)
{
    const policy = bundle.balance?.saveUpgrades;
    if (policy === undefined)
    {
        return;
    }
    for (const found of SaveUpgradeProblems(policy))
    {
        err(`${POLICY_PATH}.${found.path}`, SaveUpgradeProblemText(policy, found));
    }
}
