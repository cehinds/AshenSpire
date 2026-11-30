// CARD_LIMITS.countKeywordsAsEffects: each distinct keyword counts as one of the card's effects.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    CountCardParts,
    DEFAULT_CARD_LIMIT_RULES,
} from '../src/model/cardLimits.js';

const KEYWORD_CARD = {
    id: 'test.keywords',
    name: 'Keywords',
    keywords: [
        'exhaust',
        'retain',
    ],
    effects: [
        {
            op: 'damage',
            target: 'enemy',
            amount: 6,
        },
    ],
};

function rulesWith(countKeywordsAsEffects)
{
    return {
        ...DEFAULT_CARD_LIMIT_RULES,
        countKeywordsAsEffects,
    };
}

test('keywords count as effects only while countKeywordsAsEffects is on', () =>
{
    const effects = KEYWORD_CARD.effects.length;
    const keywords = KEYWORD_CARD.keywords.length;
    assert.equal(CountCardParts(KEYWORD_CARD, rulesWith(true)).effects, effects + keywords);
    assert.equal(CountCardParts(KEYWORD_CARD, rulesWith(false)).effects, effects);
});
