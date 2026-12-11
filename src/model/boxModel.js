// The sides of one box in the box diagram: what a side shows (its own value or the one it
// inherits), and what typing in a side or in the box label writes. A box is stored as
// { unit, all, top, right, bottom, left }; a blank side takes `all`.
import { NormalizeGrouped, SetAllSides, SetOneSide } from './groupedSides.js';

const NOTHING = '';

function isBlank(value)
{
    return value === NOTHING || value === null || value === undefined;
}

/** A typed value as it is stored: blank stays blank, a number becomes a number, else blank. */
export function ParseSide(text)
{
    const trimmed = String(text ?? NOTHING).trim();
    const number = Number(trimmed);

    return trimmed === NOTHING || !Number.isFinite(number)
        ? NOTHING
        : number;
}

/**
 * What one side of a box shows.
 * @param {object} stored The saved box.
 * @param {string} side top, right, bottom or left.
 * @param {object} keys { sides, allKey, modeKey, modeKeys }.
 * @param {string} blankShown What a side shows when nothing is set anywhere.
 * @returns {{text: string, inherited: boolean}} The text, and whether it is not this side's own.
 */
export function SideShown(stored, side, keys, blankShown)
{
    const grouped = NormalizeGrouped(stored, keys);
    const own = grouped[side];
    if (!isBlank(own))
    {
        return {
            text: String(own),
            inherited: false,
        };
    }
    const shared = grouped[keys.allKey];

    return {
        text: isBlank(shared)
            ? blankShown
            : String(shared),
        inherited: true,
    };
}

/** The box after one side is typed: only that side changes. */
export function CommitSide(stored, side, text, keys)
{
    return SetOneSide(NormalizeGrouped(stored, keys), side, ParseSide(text));
}

/** The box after its label is used: every side takes the value and the overrides clear. */
export function CommitAll(stored, text, keys)
{
    return SetAllSides(NormalizeGrouped(stored, keys), keys, ParseSide(text));
}
