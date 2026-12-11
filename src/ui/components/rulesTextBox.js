// The rules text box's layout settings (art.json, balanceIllustratedCard.rules.textBox) as the
// CSS variables the stylesheet reads, so one place sets them for every card surface.
import { balance } from '../../content/balance.js';

const TEXT_BOX = balance.illustratedCard.rules.textBox;
const CQW = 'cqw';
const NEUTRAL_SCALE = 1;

function paddingCqw(value)
{
  return Number(value) > 0
    ? Number(value)
    : 0;
}

/** The rules font size multiplier; 1 leaves today's size. */
export function RulesFontScale(textBox = TEXT_BOX)
{
  const scale = Number(textBox.fontScale);

  return scale > 0
    ? scale
    : NEUTRAL_SCALE;
}

/** The face style declarations for the rules text box, joined by ';' (no trailing one). */
export function RulesTextBoxStyle(textBox = TEXT_BOX)
{
  const justify = textBox.alignments?.[textBox.verticalAlign];
  const declarations = [
    `--ic-rules-pad-top:${paddingCqw(textBox.paddingTopCqw)}${CQW}`,
    `--ic-rules-pad-bottom:${paddingCqw(textBox.paddingBottomCqw)}${CQW}`,
  ];
  if (justify)
  {
    declarations.push(`--ic-rules-justify:${justify}`);
  }

  return declarations.join(';');
}
