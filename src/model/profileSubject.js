// The game profile a run, registries or fight carries, read without the profile model's imports,
// so low-level readers (the Simple Combat switches) stay free of import cycles.

// The profile snapshot envelope version the kernel accepts (engine/kernel/gameConfig.js).
const PROFILE_FORMAT_VERSION = 1;

/** The profile itself, or the one a subject carries; null when none. */
export function SubjectProfile(subject)
{
    if (subject?.gameProfile)
    {
        return subject.gameProfile;
    }
    const isCurrentFormat = subject?.formatVersion === PROFILE_FORMAT_VERSION;
    const isProfile = isCurrentFormat && subject?.modules;
    return isProfile
        ? subject
        : null;
}

/** A module's authored settings as stored, or null. */
export function RawGameModule(subject, moduleId)
{
    const modules = SubjectProfile(subject)?.modules;
    return modules?.[moduleId] || null;
}
