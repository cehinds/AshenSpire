// A Card Type's own look, read from its flags: the footer mark, the right-edge marks and a tint.
import settings from './cardTypeLook.json' with { type: 'json' };

const { noSigil, flags: flagNames, identityKeys } = settings;

/** The mark a Card Type names for itself, or undefined when it names none or asks for none. */
export function ChosenSigil(row)
{
    const named = row?.flags?.[flagNames.sigil];
    return named === noSigil
        ? undefined
        : named;
}

/**
 * The look a Card Type changes: only a departure from the defaults is returned, so a plain card
 * keeps its identity as it was.
 */
export function CardTypeLook(
    row,
    flagDefaults,
)
{
    const flags = row?.flags ?? {};
    const look = {};
    if (flags[flagNames.sigil] === noSigil)
    {
        look[identityKeys.markHidden] = true;
    }
    const cornerMarks = flags[flagNames.cornerMarks] ?? flagDefaults[flagNames.cornerMarks];
    if (cornerMarks === false)
    {
        look[identityKeys.cornerMarksHidden] = true;
    }
    const tint = flags[flagNames.tint] ?? flagDefaults[flagNames.tint];
    if (tint)
    {
        look[identityKeys.tint] = tint;
    }
    return look;
}
