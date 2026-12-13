import policy from '../../../games/ashenspire/ui/settings/availability.json' with { type: 'json' };

/** Prefer the run's pinned profile when available. */
export function activeSettingsProfile(context)
{
    return context?.active?.() || context?.read?.() || null;
}

/** Test a setting against the active profile or its next-run replacement. */
export function settingsRowAvailable(row, profile, nextProfile = null)
{
    const current = row.nextRunOnly ? nextProfile || profile : profile;
    if (!current)
    {
        return true;
    }
    const mode = current.foundation?.mode;
    const modules = current.modules || {};
    if (row.coreOnly)
    {
        const core = policy.coreOnly;
        return mode === core.mode && modules[core.module]?.[core.field] === core.value;
    }
    const rule = policy.rules.find(entry => entry.keys.includes(row.key));
    if (!rule || (rule.whenMode && mode !== rule.whenMode))
    {
        return true;
    }
    const target = modules[rule.module];
    if (!target || (rule.unlessMode && rule.unlessMode === target.mode))
    {
        return false;
    }
    return !rule.includes || Boolean(target.include?.includes(rule.includes));
}
