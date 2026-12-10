// statusLabels reads status names, keyword names and barrier poisePerStack directly from game
// content (statuses.json, keywords.json, features/defense/barrier.json), with zero copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import barrierFeature from '../games/ashenspire/content/features/defense/barrier.json' with { type: 'json' };
import {
    BarrierPoisePerStack,
    FeatureValue,
    KeywordDisplayName,
    StatusDisplayName,
    StatusLabel,
} from '../tools/score-studio/studio/statusLabels.js';

const fixture = {
    barrierId: 'barrier',
    wardId: 'ward',
    bleedId: 'bleed',
    exhaustId: 'exhaust',
    scoringOnlyKeywordA: 'wither',
    scoringOnlyKeywordB: 'costGrowth',
    featureOnlyId: 'poise',
    unknownStatusId: 'customDrift',
    prototypeProp: 'constructor',
    missingId: 'noSuchFeature',
    missingValue: 'noSuchValue',
};

test('StatusDisplayName and StatusLabel read authored names from game content', () =>
{
    assert.equal(StatusDisplayName(fixture.barrierId), barrierFeature.name);
    assert.equal(StatusLabel(fixture.barrierId), `${barrierFeature.name} (${fixture.barrierId})`);
    assert.equal(StatusDisplayName(fixture.wardId), 'Ward');
    assert.equal(StatusLabel(fixture.wardId), 'Ward');
    assert.equal(StatusDisplayName(fixture.bleedId), 'Bleed');
});

test('StatusDisplayName and StatusLabel handle feature-only, unknown, empty and prototype ids', () =>
{
    assert.equal(StatusDisplayName(fixture.featureOnlyId), 'Poise');
    assert.equal(StatusDisplayName(fixture.unknownStatusId), 'CustomDrift');
    assert.equal(StatusLabel(fixture.unknownStatusId), 'CustomDrift');
    assert.equal(StatusDisplayName(null), '');
    assert.equal(StatusDisplayName(undefined), '');
    assert.equal(StatusLabel(undefined), '');
    assert.equal(StatusDisplayName(fixture.prototypeProp), 'Constructor');
});

test('KeywordDisplayName reads keywords.json and falls back safely for scoring-only keywords', () =>
{
    assert.equal(KeywordDisplayName(fixture.exhaustId), 'Exhaust');
    assert.equal(KeywordDisplayName(fixture.scoringOnlyKeywordA), 'Wither');
    assert.equal(KeywordDisplayName(fixture.scoringOnlyKeywordB), 'CostGrowth');
    assert.equal(KeywordDisplayName(''), '');
    assert.equal(KeywordDisplayName(undefined), '');
});

test('BarrierPoisePerStack and FeatureValue read values directly from features/*.json', () =>
{
    assert.equal(BarrierPoisePerStack(), barrierFeature.values.poisePerStack);
    assert.throws(
        () => FeatureValue(fixture.missingId, fixture.missingValue),
        /noSuchFeature\.noSuchValue/,
    );
    assert.throws(
        () => FeatureValue(fixture.prototypeProp, fixture.missingValue),
        /constructor\.noSuchValue/,
    );
});
