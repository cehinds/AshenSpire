// The rules text box's layout settings (art.json, balanceIllustratedCard.rules.textBox) as the
// CSS variables the stylesheet reads, so one place sets them for every card surface.
import { balance } from '../../content/balance.js';
import { CardWordingSettings } from '../../model/cardTextGrammar.js';
import { AnchorPlacement } from './rulesAnchor.js';
import { ResolveSpacing, SpacingOf, SpacingUnit } from './boxSpacing.js';
import { FillTemplate } from '../../model/textTemplate.js';
import { FillMissing } from '../../model/fillMissing.js';
import { CardPxOf, FitBehaviourOf, IsSize } from '../../model/textSize.js';

const TEXT_BOX = balance.illustratedCard.rules.textBox;
const SIZE_UNITS = balance.illustratedCard.textRules.sizeUnits;
const NO_PADDING = 0;
const NOTHING = '';
const NEUTRAL_SCALE = 1;
const PERCENT = balance.illustratedCard.clips.percentScale;

// Studio sets this while it previews an unsaved edit; null means the shipped settings.
let previewTextBox = null;

// Single quotes, because the declarations sit inside a double-quoted style attribute.
function cssString(css, text)
{
  const { quote, escape } = css;

  return quote + text.replaceAll(quote, escape + quote) + quote;
}

function declaration(css, name, value)
{
  return FillTemplate(css.declaration, { name, value });
}

// A side is written when it is set, or when the stylesheet counts on it (alwaysWritten).
function spacingDeclarations(textBox, kind)
{
  const { css, spacing } = textBox;
  const stored = SpacingOf(textBox, kind);
  const sides = ResolveSpacing(stored, spacing);
  const unit = SpacingUnit(stored, spacing);
  const always = spacing.alwaysWritten[kind];

  return spacing.sides
    .filter((side) => sides[side] > NO_PADDING || always.includes(side))
    .map((side) =>
    {
      const name = css.variables[spacing.variables[kind][side]];

      return declaration(css, name, sides[side] + unit);
    });
}

// The anchored axes write where the block is pinned, how far it shifts and the room it has.
function anchorDeclarations(textBox)
{
  const { css, anchoring } = textBox;
  const placement = AnchorPlacement(textBox, PERCENT);

  return anchoring.axes
    .filter((axis) => placement[axis])
    .flatMap((axis) =>
    {
      const { at, shift, share } = placement[axis];
      const names = anchoring.variables[axis];
      const written = {
        [names.at]: at,
        [names.shift]: shift,
        [names.room]: share * PERCENT,
      };

      return Object.entries(written).map(([name, amount]) =>
      {
        return declaration(css, css.variables[name], amount + css.percent);
      });
    });
}

/** The face attributes: which axes are anchored (the stylesheet reads them), and the card type. */
export function RulesFaceAttributes(cardType, textBox = previewTextBox || TEXT_BOX, cardId = NOTHING)
{
  const { anchoring } = textBox;
  const placement = AnchorPlacement(textBox, PERCENT);
  const { cardTypeAttribute: typeName, cardIdAttribute: idName } = balance.illustratedCard.textRules;
  const written = anchoring.axes
    .filter((axis) => placement[axis])
    .map((axis) => FillTemplate(anchoring.attributeTemplate, {
      name: anchoring.attributes[axis],
      value: anchoring.attributeValue,
    }));
  if (cardType)
  {
    written.push(FillTemplate(anchoring.attributeTemplate, { name: typeName, value: cardType }));
  }
  if (cardId && idName)
  {
    written.push(FillTemplate(anchoring.attributeTemplate, { name: idName, value: cardId }));
  }

  return written.join(NOTHING);
}

// The line under the keyword line: nothing is written when it is off, so the stylesheet draws none.
function ruleDeclarations(css, rule)
{
  if (!rule?.show)
  {
    return [];
  }
  const names = css.variables;

  return [
    declaration(css, names.ruleWidth, rule.thicknessCqw + css.unit),
    declaration(css, names.ruleColor, rule.color),
    declaration(css, names.ruleGap, rule.marginCqw + css.unit),
    declaration(css, names.ruleSpan, rule.widths?.[rule.width]),
  ];
}

/** The text box settings in force: the ones Studio is previewing, else the game's. */
/** True while Score Studio is previewing a text box it is editing. */
export function InEditorPreview()
{
  return Boolean(previewTextBox);
}

export function CurrentTextBox()
{
  return previewTextBox || TEXT_BOX;
}

// A saved text box without a fit behaviour keeps the one its scales meant.
function withFitBehaviour(textBox)
{
  const behaviour = FitBehaviourOf({
    fitBehaviours: TEXT_BOX.fitBehaviours,
    ...textBox,
  });

  return {
    ...textBox,
    fitBehaviour: behaviour,
  };
}

/** Studio hands in the text box settings it is editing, or null to go back to the game's. */
export function SetRulesTextBoxPreview(textBox)
{
  previewTextBox = textBox
    ? FillMissing(TEXT_BOX, withFitBehaviour(textBox))
    : null;
}

/** The rules font size multiplier; 1 leaves today's size. */
export function RulesFontScale(textBox = previewTextBox || TEXT_BOX)
{
  const scale = Number(textBox.fontScale);

  return scale > NO_PADDING
    ? scale
    : NEUTRAL_SCALE;
}

/** The face style declarations for the rules text box, each after the separator so it appends to a style. */
export function RulesTextBoxStyle(
  textBox = previewTextBox || TEXT_BOX,
  rule = CardWordingSettings().keywordRule,
  wording = CardWordingSettings(),
)
{
  const { css } = textBox;
  const names = css.variables;
  const justify = textBox.alignments?.[textBox.verticalAlign];
  const declarations = [
    ...textBox.spacing.kinds.flatMap((kind) => spacingDeclarations(textBox, kind)),
    ...anchorDeclarations(textBox),
    ...ruleDeclarations(css, rule),
    declaration(css, names.abilityJoiner, cssString(css, wording.abilityJoin?.joiner ?? NOTHING)),
  ];
  if (justify)
  {
    declarations.push(declaration(css, names.justify, justify));
  }
  if (names.partGap && textBox.partGap !== undefined && textBox.partGap !== NOTHING)
  {
    declarations.push(declaration(css, names.partGap, textBox.partGap + css.unit));
  }
  if (names.lineWrap && textBox.lineWrap)
  {
    declarations.push(declaration(css, names.lineWrap, textBox.lineWrap));
  }

  return declarations
    .map(written => css.separator + written)
    .join(NOTHING);
}

/** One string that changes whenever a text box setting does, for caches keyed on how a face looks. */
export function RulesTextBoxSignature()
{
  const textBox = previewTextBox || TEXT_BOX;

  return RulesTextBoxStyle() + textBox.css.separator + JSON.stringify(textBox);
}

function positive(value)
{
  const amount = Number(value);

  return amount > NO_PADDING
    ? amount
    : null;
}

function smallest(values)
{
  const found = values.filter((value) => value !== null);

  return found.length
    ? Math.min(...found)
    : null;
}

function clampTo(size, floor, ceiling)
{
  const raised = floor === null
    ? size
    : Math.max(size, floor);

  return ceiling === null
    ? raised
    : Math.min(raised, Math.max(ceiling, floor ?? ceiling));
}

// A card-width share and an absolute pixel size, each blank when not set.
function inCardWidths(cqw, width)
{
  const amount = positive(cqw);

  return amount === null
    ? null
    : amount * width / PERCENT;
}

function clampFloor(textBox, width)
{
  const sizes = [inCardWidths(textBox.clampMinCqw, width), positive(textBox.clampMinPx)];
  const found = sizes.filter((size) => size !== null);

  return found.length
    ? Math.max(...found)
    : null;
}

function sizeInPx(size, width)
{
  return IsSize(size)
    ? CardPxOf(size, SIZE_UNITS, width)
    : null;
}

function clampCeiling(textBox, width)
{
  return smallest([inCardWidths(textBox.clampMaxCqw, width), positive(textBox.clampMaxPx)]);
}

/**
 * The font sizes a rules text may take on a card, by the text box mode and clamp.
 * @param {{base: number, top: number, width: number}} card The base size, the largest authored
 *   size (both in px at this card width) and the card's width in px.
 * @param {object} textBox The text box settings.
 * @returns {{low: number, high: number, min: number|null}} The fit's bounds, and the clamp's own
 *   floor so a later step never goes under it.
 */
export function RulesFontBounds(card, textBox = previewTextBox || TEXT_BOX)
{
  const { base, top, width } = card;
  const behaviours = textBox.fitBehaviours ?? TEXT_BOX.fitBehaviours;
  const behaviour = FitBehaviourOf({
    fitBehaviours: behaviours,
    ...textBox,
  });
  const minScale = positive(textBox.minScale) ?? NEUTRAL_SCALE;
  const fixedSize = inCardWidths(textBox.fixedCqw, width) ?? base;
  const isFixed = textBox.mode === textBox.modes?.fixed;
  const maxScale = positive(textBox.maxScale) ?? NEUTRAL_SCALE;
  const sizeLow = sizeInPx(textBox.minSizePt, width);
  const sizeHigh = sizeInPx(textBox.maxSizePt, width);
  const grows = behaviour === behaviours.grow;
  const high = isFixed
    ? fixedSize
    : (grows && sizeHigh) || top * (grows ? maxScale : NEUTRAL_SCALE);
  const scaledLow = (isFixed
    ? fixedSize
    : base) * minScale;
  const low = behaviour === behaviours.fixed
    ? top
    : sizeLow ?? scaledLow;
  const floor = clampFloor(textBox, width);
  const ceiling = clampCeiling(textBox, width);
  const bounded = clampTo(high, floor, ceiling);

  return {
    low: Math.min(clampTo(low, floor, ceiling), bounded),
    high: bounded,
    min: floor,
  };
}

function boundSettings(textBox)
{
  return textBox.bounds[textBox.boundedBy] ?? {};
}

/** True when the fit's limit is the text box itself, which clips its text; other limits do not. */
export function BoundsAtTextBox(textBox = previewTextBox || TEXT_BOX)
{
  const { source } = boundSettings(textBox);

  return source === undefined || source === textBox.boundSources.layer;
}

/**
 * The height the fit measures the rules text against, by what the text box is bounded by.
 * @param {{face: Element, layer: Element}} row The face and the text's own layer.
 * @param {number} boxHeight The text box's inner height, used when it is the bound.
 * @param {object} textBox The text box settings.
 * @returns {number} The height in px; Infinity when nothing bounds the text.
 */
export function RulesBoundHeight(row, boxHeight, textBox = previewTextBox || TEXT_BOX)
{
  const bound = boundSettings(textBox);
  const { source, component } = bound;
  const { boundSources } = textBox;
  if (source === boundSources.none)
  {
    return Infinity;
  }
  const room = AnchorPlacement(textBox, PERCENT).y?.share ?? NEUTRAL_SCALE;
  if (source === boundSources.face)
  {
    return row.face.clientHeight * room;
  }
  if (source !== boundSources.component)
  {
    return boxHeight * room;
  }
  const selector = FillTemplate(textBox.boundSelector, { component });

  const height = row.face.querySelector(selector)?.clientHeight ?? boxHeight;

  return height * room;
}

/** The style declarations for the rules text, by whether the text box itself bounds it. */
export function RulesBoundStyle(textBox = previewTextBox || TEXT_BOX)
{
  return BoundsAtTextBox(textBox)
    ? textBox.boundStyle.atTextBox
    : textBox.boundStyle.beyondTextBox;
}

/** The rules line height: the setting when it is a positive number, else the fit's own. */
export function RulesLineHeight(fallback, textBox = previewTextBox || TEXT_BOX)
{
  return positive(textBox.lineHeight) ?? fallback;
}

/** The rules text-align: the horizontal setting when it names one, else the layer's own. */
export function RulesTextAlign(fallback, textBox = previewTextBox || TEXT_BOX)
{
  return textBox.horizontalAlignments?.[textBox.horizontalAlign] ?? fallback;
}

/** The pixels the rules text keeps clear of its box edge, never below zero. */
export function RulesEdgeClearancePx(textBox = previewTextBox || TEXT_BOX)
{
  return Math.max(NO_PADDING, Number(textBox.edgeClearancePx) || NO_PADDING);
}
