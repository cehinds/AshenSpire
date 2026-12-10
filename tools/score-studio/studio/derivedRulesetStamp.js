// Re-stamps a saved attributes draft to the derived-stat ruleset the editor writes.

/**
 * Returns the draft with its derived-stat table raised to the current ruleset version.
 * @param {object} data A saved draft or undo snapshot.
 * @param {number} currentVersion The ruleset version the editor writes.
 * @returns {object} The same draft when current; otherwise a copy with the version raised.
 */
export function WithCurrentDerivedRuleset(data, currentVersion)
{
    const savedRules = data?.derivedStatRules;
    const isOlder = savedRules?.rulesetVersion < currentVersion;

    if (!isOlder)
    {
        return data;
    }

    return {
        ...data,
        derivedStatRules: {
            ...savedRules,
            rulesetVersion: currentVersion,
        },
    };
}
