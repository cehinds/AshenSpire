// A card or move shows its Block break only while the break applies (owner, 2026-11-29): with the
// Block-break gate closed, the face drops the {breakBlock} sentence and the effect drops its break.
import { BlockBreakBonusActive } from './combatMechanics.js';

const BREAK_FIELDS = Object.freeze([
  'breakBlock',
  'blockBreak',
]);
const BREAK_TOKEN = '{breakBlock}';
const SENTENCE_END = '.';
const BREAK_SENTENCE = /[^.]*\{breakBlock\}[^.]*\.?\s*/g;

function carriesBreak(effect)
{
  return BREAK_FIELDS.some(field => effect?.[field] != null);
}

function withoutBreak(effect)
{
  if (!carriesBreak(effect))
  {
    return effect;
  }
  const kept = { ...effect };
  for (const field of BREAK_FIELDS)
  {
    delete kept[field];
  }
  return kept;
}

// "Break {breakBlock} Block. Deal {damage} damage." reads "Deal {damage} damage."
function withoutBreakSentence(text)
{
  if (typeof text !== 'string' || !text.includes(BREAK_TOKEN))
  {
    return text;
  }
  const trimmed = text.replace(BREAK_SENTENCE, '').trim();
  return trimmed && !trimmed.endsWith(SENTENCE_END) && text.trim().endsWith(SENTENCE_END)
    ? `${trimmed}${SENTENCE_END}`
    : trimmed;
}

function withoutBreakLines(lines)
{
  if (!Array.isArray(lines))
  {
    return lines;
  }
  return lines
    .map(withoutBreakSentence)
    .filter(line => line);
}

/** The definition as the current rules show it: unchanged while the Block break applies. */
export function GateBlockBreakFace(definition, context)
{
  const effects = definition?.effects;
  if (!Array.isArray(effects) || !effects.some(carriesBreak) || BlockBreakBonusActive(context))
  {
    return definition;
  }
  return {
    ...definition,
    effects: effects.map(withoutBreak),
    textTemplate: withoutBreakSentence(definition.textTemplate),
    ...(definition.faceTemplate
      ? { faceTemplate: withoutBreakLines(definition.faceTemplate) }
      : {}),
  };
}
