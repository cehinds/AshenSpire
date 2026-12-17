// countKeywords: each distinct keyword adds one effect to the effect-count score.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BaseFace, ScoreCard } from '../src/model/combatPower.js';
import { scoringContract } from './helpers/scoring-contract.mjs';

const EFFECT_COUNT_PART = 'effect count';
const KEYWORDS = [
    'exhaust',
    'retain',
];

function keywordFace()
{
    return {
        ...BaseFace(),
        dmg: 12,
        blk: 6,
        kw: [...KEYWORDS],
    };
}

function scoringWith(countKeywords)
{
    const scoring = scoringContract();
    scoring.effectCount.countKeywords = countKeywords;
    return scoring;
}

test('keywords add to the effect count only while countKeywords is on', () =>
{
    const counted = ScoreCard(keywordFace(), scoringWith(true)).parts[EFFECT_COUNT_PART];
    const plain = ScoreCard(keywordFace(), scoringWith(false)).parts[EFFECT_COUNT_PART];
    const weight = scoringContract().effectCount.weight;
    assert.equal(counted - plain, KEYWORDS.length * weight);
});
