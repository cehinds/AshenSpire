// Padding and margin as the text box settings store them: one `all` every side inherits and a
// value per side that overrides it. A blank side inherits; an older save's mode and its
// paddingTopCqw keys still read.
import { NormalizeGrouped } from '../../model/groupedSides.js';

const NO_SPACE = 0;
const NOTHING = '';

function amount(value, allowNegative = false)
{
  if (value === NOTHING || value === null || value === undefined)
  {
    return null;
  }
  const number = Number(value);

  return Number.isFinite(number)
    ? (allowNegative ? number : Math.max(number, NO_SPACE))
    : null;
}

/**
 * An old save keeps padding in two number keys of the text box; read them as the sides they set.
 * @param {object} textBox The text box settings.
 * @param {string} kind padding or margin.
 * @returns {object|undefined} The kind's own spacing, or one built from the old keys.
 */
export function SpacingOf(textBox, kind)
{
  const { spacing } = textBox;
  if (textBox[kind])
  {
    return textBox[kind];
  }
  const legacy = spacing.legacy[kind];
  if (!legacy)
  {
    return undefined;
  }
  const sides = Object.fromEntries(Object.entries(legacy).map(([side, key]) =>
  {
    return [side, textBox[key]];
  }));

  return sides;
}

/**
 * The four sides of one spacing, each a number in the spacing's unit.
 * @param {object} spacing The stored { unit, all, top, right, bottom, left }; an older save's
 *   mode with x and y still reads.
 * @param {object} config The textBox.spacing settings (sides, allKey, modeKey, modeKeys).
 * @param {object} inherited The sides a blank one falls back to; none means zero.
 * @param {boolean} allowNegative True for a layer fit, whose inset may reach past its source.
 * @returns {{top: number, right: number, bottom: number, left: number}} The values.
 */
export function ResolveSpacing(spacing, config, inherited = {}, allowNegative = false)
{
  const grouped = NormalizeGrouped(spacing, config);
  const shared = amount(grouped[config.allKey], allowNegative);

  return Object.fromEntries(config.sides.map((side) =>
  {
    const own = amount(grouped[side], allowNegative);

    return [side, own ?? shared ?? inherited[side] ?? NO_SPACE];
  }));
}

/** The unit a spacing writes in: its own, else the default. */
export function SpacingUnit(spacing, config)
{
  return spacing?.unit || config.defaultUnit;
}
