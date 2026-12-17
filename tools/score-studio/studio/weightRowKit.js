// Shared parts of the Weights row data: the steps, the surcharge switch and the scoring-note check.

export const FLAT_STEP = 1;
export const MULTIPLIER_STEP = 0.05;
export const HALF_STEP = 0.5;
export const QUARTER_STEP = 0.25;
const SCORING_NOTE_PREFIX = '$';

export function StepFor(isMultiplier)
{
    return isMultiplier
        ? MULTIPLIER_STEP
        : FLAT_STEP;
}

export function IsScoringNote(key)
{
    return key[0] === SCORING_NOTE_PREFIX;
}

// The surcharge switch: off disables the row's CP surcharge. `target` returns the live rule.
export function SurchargeSwitch(entry, repoEntry, target)
{
    return {
        value: entry?.surchargeEnabled !== false,
        base: repoEntry?.surchargeEnabled !== false,
        set: (on) =>
        {
            target().surchargeEnabled = Boolean(on);
        },
    };
}
