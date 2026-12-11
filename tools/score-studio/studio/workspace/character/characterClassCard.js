// The class card of a character as the inspector sees it: the same row the game's class holds,
// so the derived stats count the card's attribute points the way the fight does.
import classCard from '../../../../../engine/kernel/classCard.json' with { type: 'json' };
import { IsPassiveClassCard } from '../../../../../engine/kernel/classCardBonus.js';
import { gameContent } from '../../../../../src/model/gameProfile.js';
import words from './characterClassCard.json' with { type: 'json' };

let customClassesSource = () => undefined;

/** Lets the live Studio say where the project's custom classes are; headless callers need none. */
export function UseCustomClasses(source)
{
    customClassesSource = source;
}

/** The project's custom classes, or undefined when no source was given. */
export function ProjectCustomClasses()
{
    return customClassesSource();
}

function classRowNamed(hydrated, registries, customClasses)
{
    const custom = (customClasses ?? []).find((entry) => entry.id === hydrated.classId);
    const nameId = String(custom?.name ?? '').toLowerCase();

    return registries.classes?.has?.(nameId)
        ? registries.classes.get(nameId)
        : null;
}

/**
 * @param {object} hydrated The character record.
 * @param {object | null} classDef The class row the record's class id names.
 * @param {object} registries The registries (with the game profile).
 * @param {object[] | undefined} customClasses The project's custom classes.
 * @returns {object | undefined} A class row naming the class card, or undefined for none.
 */
export function ClassCardRowFor(hydrated, classDef, registries, customClasses)
{
    if (IsPassiveClassCard(classDef))
    {
        return classDef;
    }
    if (hydrated?.[words.authoredFlag] !== false)
    {
        return undefined;
    }
    const specials = gameContent(registries?.gameProfile, words.contentKey)?.[words.specialsKey] ?? {};
    const named = classRowNamed(hydrated, registries, customClasses);
    const special = specials[hydrated.id] ?? specials[classDef?.id] ?? specials[named?.id];

    return special
        ? { [classCard.passiveField]: special }
        : undefined;
}
