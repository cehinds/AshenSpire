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

function blockCarriesBreak(block)
{
    return Array.isArray(block?.effects) && block.effects.some(carriesBreak);
}

// One face block (a card, or its `upgrade`) without its Block break or the sentence naming it.
function withoutBreakFace(block)
{
    if (!block || typeof block !== 'object')
    {
        return block;
    }
    const gated = { ...block };
    if (Array.isArray(block.effects))
    {
        gated.effects = block.effects.map(withoutBreak);
    }
    if (block.textTemplate !== undefined)
    {
        gated.textTemplate = withoutBreakSentence(block.textTemplate);
    }
    if (block.faceTemplate)
    {
        gated.faceTemplate = withoutBreakLines(block.faceTemplate);
    }
    return gated;
}

/** The definition as the current rules show it: unchanged while the Block break applies. */
export function GateBlockBreakFace(definition, context)
{
    const breaks = blockCarriesBreak(definition) || blockCarriesBreak(definition?.upgrade);
    if (!breaks || BlockBreakBonusActive(context))
    {
        return definition;
    }
    const gated = withoutBreakFace(definition);
    if (definition.upgrade)
    {
        gated.upgrade = withoutBreakFace(definition.upgrade);
    }
    return gated;
}
