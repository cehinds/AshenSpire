// Deck rules: the effective rules of a deck and the rule breaks it has. Pure; warnings only.
import rulesTable from './deckRules.json' with { type: 'json' };
import { CopiesOf, DeckSize } from './deckCopies.js';

const { codes } = rulesTable;

/** The deck's rules: its own fields over the defaults. */
export function EffectiveRules(deck)
{
    const own = deck?.rules || {};
    const defaults = rulesTable.defaults;
    return {
        maxCopies: own.maxCopies ?? defaults.maxCopies,
        rarityLimits: own.rarityLimits ?? defaults.rarityLimits,
        minSize: own.minSize ?? defaults.minSize,
        maxSize: own.maxSize ?? defaults.maxSize,
        allowedClasses: own.allowedClasses ?? defaults.allowedClasses,
    };
}

function cardBreaks(deck, card, rules, rarityTotals)
{
    const breaks = [];
    const copies = CopiesOf(deck, card.id);
    if (copies > rules.maxCopies)
    {
        breaks.push({
            code: codes.copies,
            cardId: card.id,
            have: copies,
            limit: rules.maxCopies,
        });
    }
    const limit = rules.rarityLimits[card.rarity];
    if (limit !== undefined && rarityTotals[card.rarity] > limit)
    {
        breaks.push({
            code: codes.rarity,
            cardId: card.id,
            rarity: card.rarity,
            have: rarityTotals[card.rarity],
            limit,
        });
    }
    const classId = card.class || rulesTable.alwaysAllowedClass;
    const allowed = rules.allowedClasses;
    if (allowed.length && classId !== rulesTable.alwaysAllowedClass && !allowed.includes(classId))
    {
        breaks.push({
            code: codes.class,
            cardId: card.id,
            classId,
        });
    }
    return breaks;
}

function sizeBreaks(deck, rules)
{
    const size = DeckSize(deck);
    if (size < rules.minSize)
    {
        return [
            {
                code: codes.tooSmall,
                have: size,
                limit: rules.minSize,
            },
        ];
    }
    if (size > rules.maxSize)
    {
        return [
            {
                code: codes.tooBig,
                have: size,
                limit: rules.maxSize,
            },
        ];
    }
    return [];
}

/** Every rule the deck breaks: per-card breaks carry cardId, the size breaks do not. */
export function DeckRuleBreaks(deck, cards)
{
    const rules = EffectiveRules(deck);
    const byId = new Map((cards || []).map(card => [card.id, card]));
    const held = deck.cardIds.map(id => byId.get(id)).filter(Boolean);
    const rarityTotals = {};
    for (const card of held)
    {
        rarityTotals[card.rarity] = (rarityTotals[card.rarity] || 0) + CopiesOf(deck, card.id);
    }
    return [
        ...held.flatMap(card => cardBreaks(deck, card, rules, rarityTotals)),
        ...sizeBreaks(deck, rules),
    ];
}
