// Padding and margin as the text box settings store them: a mode (all, axis or sides) and the
// values that mode reads. A blank side inherits; an old save's paddingTopCqw keys still read.
const NO_SPACE = 0;
const NOTHING = '';

function amount(value)
{
  if (value === NOTHING || value === null || value === undefined)
  {
    return null;
  }
  const number = Number(value);

  return Number.isFinite(number)
    ? Math.max(number, NO_SPACE)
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

  return {
    mode: spacing.modes.sides,
    ...sides,
  };
}

/**
 * The four sides of one spacing, each a number in the spacing's unit.
 * @param {object} spacing The stored { mode, unit, all, x, y, top, right, bottom, left }.
 * @param {object} config The textBox.spacing settings (modes, sides, modeKeys).
 * @param {object} inherited The sides a blank one falls back to; none means zero.
 * @returns {{top: number, right: number, bottom: number, left: number}} The values.
 */
export function ResolveSpacing(spacing, config, inherited = {})
{
  const mode = spacing?.mode ?? config.defaultMode;
  const keys = config.modeKeys[mode] ?? config.modeKeys[config.defaultMode];

  return Object.fromEntries(config.sides.map((side) =>
  {
    const own = amount(spacing?.[keys[side]]);

    return [side, own ?? inherited[side] ?? NO_SPACE];
  }));
}

/** The unit a spacing writes in: its own, else the default. */
export function SpacingUnit(spacing, config)
{
  return spacing?.unit || config.defaultUnit;
}
