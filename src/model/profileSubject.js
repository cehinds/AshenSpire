// The game profile a run, registries or fight carries, read without the profile model's imports,
// so low-level readers (the Simple Combat switches) stay free of import cycles.

/** The profile itself, or the one a subject carries; null when none. */
export function SubjectProfile(subject)
{
    if (subject?.gameProfile)
    {
        return subject.gameProfile;
    }
    const isProfile = subject?.formatVersion === 1 && subject?.modules;
    return isProfile
        ? subject
        : null;
}

/** A module's authored settings as stored, or null. */
export function RawGameModule(subject, moduleId)
{
    return SubjectProfile(subject)?.modules?.[moduleId] || null;
}
