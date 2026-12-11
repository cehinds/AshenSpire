// The text box fit settings for one card type: the shipped text box, then each matching rule's
// fit (mode, clamp, bounds, line height, alignment, anchor, padding, margin) from least to most
// specific. A blank field never overrides, so it inherits.
import { CurrentTextBox } from './rulesTextBox.js';
import { AutoScaleOf } from '../../model/textSize.js';
import { MatchingRules, RulesInForce } from './textRules.js';

const NOTHING = '';

function isBlank(value, inherit)
{
  return value === NOTHING
    || value === null
    || value === undefined
    || Object.values(inherit).includes(value);
}

function isGroup(value)
{
  return value instanceof Object && !Array.isArray(value);
}

// A rule that sets a group's all value starts every side over, so it wins on every side.
function resetSides(base, layer, textBox)
{
  const { sides, allKey } = textBox.spacing;
  if (isBlank(layer[allKey], {}))
  {
    return base;
  }

  return {
    ...base,
    ...Object.fromEntries(sides.map((side) => [side, NOTHING])),
  };
}

function overlayFit(base, layer, config, textBox)
{
  const result = { ...base };

  for (const [key, value] of Object.entries(layer))
  {
    if (isGroup(value) && isGroup(base[key]))
    {
      const start = config.grouped.includes(key)
        ? resetSides(base[key], value, textBox)
        : base[key];
      result[key] = overlayFit(start, value, config, textBox);
    }
    else if (!isBlank(value, config.inherit))
    {
      result[key] = value;
    }
  }

  return result;
}

/**
 * The text box settings one card type's rules text uses.
 * @param {string} cardType A card type id, or blank when unknown.
 * @param {object} textBox The settings to start from; the text box in force by default.
 * @param {object} textRules The rules; the ones in force by default.
 * @returns {object} The text box with every matching rule's fit laid over it.
 */
export function FitSettingsFor(
  cardType,
  textBox = CurrentTextBox(),
  textRules = RulesInForce(),
  cardId = '',
)
{
  const { fit } = textRules;
  const config = {
    ...fit,
    inherit: textRules.inherit,
  };

  return MatchingRules(fit.section, cardType, textRules, cardId)
    .map((rule) => rule[fit.key])
    .filter(Boolean)
    .reduce((settings, layer) => overlayFit(settings, layer, config, textBox), textBox);
}

/**
 * Whether one text section's size follows its box: the section's rules' fit.autoScale over the
 * box's, a blank one inheriting.
 * @param {string} section A section id from textRules.sections.
 * @param {string} cardType A card type id, or blank when unknown.
 * @param {string} cardId A card id, or blank when unknown.
 * @param {object} textBox The settings to start from; the text box in force by default.
 * @param {object} textRules The rules; the ones in force by default.
 * @returns {boolean} False when the section keeps one size as its box is scaled.
 */
export function AutoScaleFor(
  section,
  cardType,
  cardId = NOTHING,
  textBox = CurrentTextBox(),
  textRules = RulesInForce(),
)
{
  const { fit } = textRules;
  const setting = MatchingRules(section, cardType, textRules, cardId)
    .map((rule) => rule[fit.key]?.autoScale)
    .filter((value) => !isBlank(value, textRules.inherit))
    .at(-1);

  return AutoScaleOf({
    ...textBox,
    ...(setting === undefined
      ? {}
      : { autoScale: setting }),
  });
}
