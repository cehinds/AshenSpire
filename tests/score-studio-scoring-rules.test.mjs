// scoringRules reads scoring-rule numbers from live state.scoring, falling back to scoring.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import scoringSource from '../games/ashenspire/content/scoring.json' with { type: 'json' };

globalThis.localStorage ??= {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
};
globalThis.location ??= {
    pathname: '/',
    search: '',
    href: 'http://localhost/',
};
await import('../tools/score-studio/studio/cardEdit.js');
const {
    AreaEnemies,
    CountRuleFallback,
    HybridMagicShare,
    ItemBlockDefaults,
    ItemScoringFallback,
    MaxAmountLimit,
    MaxRank,
    MaxStacksLimit,
    ScoreMatchTolerance,
    StatusRounds,
    TagDefault,
} = await import('../tools/score-studio/studio/scoringRules.js');

test('scoringRules reads shipped scoring.json defaults with zero hardcoded copies', () =>
{
    const empty = {};
    assert.equal(AreaEnemies(empty), scoringSource.model.ENEMIES);
    assert.equal(StatusRounds(empty), scoringSource.model.R);
    assert.equal(MaxRank(empty), scoringSource.rank.maxRank);
    assert.equal(HybridMagicShare(empty), scoringSource.cardModel.hybridMagicShare);
    assert.equal(ScoreMatchTolerance(empty), scoringSource.cardModel.scoreMatchTolerance);
    assert.equal(MaxStacksLimit(empty), scoringSource.cardModel.maxStacks);
    assert.equal(MaxAmountLimit(empty), scoringSource.cardModel.maxAmount);
    assert.equal(CountRuleFallback('effectCount'), scoringSource.effectCount.weight);
    assert.equal(CountRuleFallback('drawbackCount'), scoringSource.drawbackCount.weight);
    assert.equal(TagDefault('maxStacks', empty), scoringSource.cardModel.tagDefaults.maxStacks);
    assert.equal(ItemScoringFallback('conditionFactor'), scoringSource.items.conditionFactor);
    assert.deepEqual(ItemBlockDefaults('plays'), scoringSource.items.plays);
});

test('scoringRules reflects live edits made on the Weights tab without code changes', () =>
{
    const edited = {
        model: {
            ENEMIES: 4,
            R: 5,
        },
        rank: {
            maxRank: 8,
        },
        cardModel: {
            hybridMagicShare: 0.75,
            scoreMatchTolerance: 0.1,
            maxStacks: 45,
            maxAmount: 150,
            tagDefaults: {
                maxStacks: 6,
            },
        },
    };
    assert.equal(AreaEnemies(edited), 4);
    assert.equal(StatusRounds(edited), 5);
    assert.equal(MaxRank(edited), 8);
    assert.equal(HybridMagicShare(edited), 0.75);
    assert.equal(ScoreMatchTolerance(edited), 0.1);
    assert.equal(MaxStacksLimit(edited), 45);
    assert.equal(MaxAmountLimit(edited), 150);
    assert.equal(TagDefault('maxStacks', edited), 6);
});

test('scoringRules rejects non-finite, zero, and prototype-property inputs safely', () =>
{
    const invalid = {
        model: {
            ENEMIES: 0,
            R: 'bad',
        },
        rank: {
            maxRank: -1,
        },
        cardModel: {
            hybridMagicShare: Number.NaN,
            scoreMatchTolerance: -5,
            maxStacks: '" onclick="x',
            maxAmount: 0,
        },
    };
    assert.equal(AreaEnemies(invalid), scoringSource.model.ENEMIES);
    assert.equal(StatusRounds(invalid), scoringSource.model.R);
    assert.equal(MaxRank(invalid), scoringSource.rank.maxRank);
    assert.equal(HybridMagicShare(invalid), scoringSource.cardModel.hybridMagicShare);
    assert.equal(ScoreMatchTolerance(invalid), scoringSource.cardModel.scoreMatchTolerance);
    assert.equal(MaxStacksLimit(invalid), scoringSource.cardModel.maxStacks);
    assert.equal(MaxAmountLimit(invalid), scoringSource.cardModel.maxAmount);
    assert.equal(TagDefault('toString', {}), undefined);
    assert.deepEqual(ItemBlockDefaults('constructor'), {});
    assert.equal(ItemScoringFallback('constructor'), undefined);
});
