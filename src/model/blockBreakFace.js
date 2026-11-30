// A card or move shows its Block break only while the break applies.
// With the Block-break gate closed, the face drops the break sentence and the effect drops its break.
import { balance } from '../content/balance.js';
import { BlockBreakBonusActive } from './combatMechanics.js';

const breakFaceRules = balance.blockBreakFace;
const breakSentencePattern = new RegExp(
    breakFaceRules.sentencePattern,
    breakFaceRules.sentenceFlags,
);

function carriesBreak(effect)
{
    return breakFaceRules.fields.some(field => effect?.[field] != null);
}

function withoutBreak(effect)
{
    if (!carriesBreak(effect))
    {
        return effect;
    }
    const effectWithoutBreak = { ...effect };
    for (const field of breakFaceRules.fields)
    {
        delete effectWithoutBreak[field];
    }
    return effectWithoutBreak;
}

// "Break {breakBlock} Block. Deal {damage} damage." reads "Deal {damage} damage."
function withoutBreakSentence(text)
{
    if (typeof text !== 'string' || !text.includes(breakFaceRules.token))
    {
        return text;
    }
    const sentenceEnd = breakFaceRules.sentenceEnd;
    const remainingText = text.replace(breakSentencePattern, '').trim();
    const sourceEndedSentence = text.trim().endsWith(sentenceEnd);
    const needsSentenceEnd = remainingText
        && !remainingText.endsWith(sentenceEnd)
        && sourceEndedSentence;
    return needsSentenceEnd
        ? `${remainingText}${sentenceEnd}`
        : remainingText;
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
    const gatedBlock = { ...block };
    if (Array.isArray(block.effects))
    {
        gatedBlock.effects = block.effects.map(withoutBreak);
    }
    if (block.textTemplate !== undefined)
    {
        gatedBlock.textTemplate = withoutBreakSentence(block.textTemplate);
    }
    if (block.faceTemplate)
    {
        gatedBlock.faceTemplate = withoutBreakLines(block.faceTemplate);
    }
    return gatedBlock;
}

/** The definition as the current rules show it: unchanged while the Block break applies. */
export function GateBlockBreakFace(definition, context)
{
    const upgradeCarriesBreak = blockCarriesBreak(definition?.upgrade);
    const carriesAnyBreak = blockCarriesBreak(definition) || upgradeCarriesBreak;
    if (!carriesAnyBreak || BlockBreakBonusActive(context))
    {
        return definition;
    }
    const gatedDefinition = withoutBreakFace(definition);
    if (definition.upgrade)
    {
        gatedDefinition.upgrade = withoutBreakFace(definition.upgrade);
    }
    return gatedDefinition;
}
