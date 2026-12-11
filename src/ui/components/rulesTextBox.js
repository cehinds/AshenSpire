// The rules text box's layout settings (art.json, balanceIllustratedCard.rules.textBox) as the
// CSS variables the stylesheet reads, so one place sets them for every card surface.
import { balance } from '../../content/balance.js';
import { balanceCardText } from '../../model/effectConfig.js';
import { FillTemplate } from '../../model/textTemplate.js';

const TEXT_BOX = balance.illustratedCard.rules.textBox;
const LINE_STYLE = balanceCardText.faceStyle;
const NO_PADDING = 0;
const NOTHING = '';
const NEUTRAL_SCALE = 1;

// Studio sets this while it previews an unsaved edit; null means the shipped settings.
let previewTextBox = null;

function declaration(css, name, value)
{
  return FillTemplate(css.declaration, { name, value });
}

function paddingCqw(css, value)
{
  const amount = Number(value) > NO_PADDING
    ? Number(value)
    : NO_PADDING;

  return amount + css.unit;
}

/** Studio hands in the text box settings it is editing, or null to go back to the game's. */
export function SetRulesTextBoxPreview(textBox)
{
  previewTextBox = textBox || null;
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
export function RulesTextBoxStyle(textBox = previewTextBox || TEXT_BOX, lineStyle = LINE_STYLE)
{
  const { css } = textBox;
  const names = css.variables;
  const justify = textBox.alignments?.[textBox.verticalAlign];
  const declarations = [
    declaration(css, names.padTop, paddingCqw(css, textBox.paddingTopCqw)),
    declaration(css, names.padBottom, paddingCqw(css, textBox.paddingBottomCqw)),
    declaration(css, names.keywordWeight, lineStyle.keywordWeight),
    declaration(css, names.reminderStyle, lineStyle.reminderStyle),
  ];
  if (justify)
  {
    declarations.push(declaration(css, names.justify, justify));
  }

  return declarations
    .map(written => css.separator + written)
    .join(NOTHING);
}

/** One string that changes whenever a text box setting does, for caches keyed on how a face looks. */
export function RulesTextBoxSignature()
{
  return RulesTextBoxStyle() + (previewTextBox || TEXT_BOX).css.separator + RulesFontScale();
}
