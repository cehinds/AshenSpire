// statusLabels reads status names, keyword names and barrier poisePerStack directly from game
// content (statuses.json, keywords.json, features/defense/barrier.json), with zero copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import barrierFeature from '../content/source/features/defense/barrier.json' with { type: 'json' };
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

test('KeywordDisplayName reads authored keyword names from keywords.json', () =>
{
    assert.equal(KeywordDisplayName(fixture.exhaustId), 'Exhaust');
});

test('BarrierPoisePerStack and FeatureValue read values directly from features/*.json', () =>
{
    assert.equal(BarrierPoisePerStack(), barrierFeature.values.poisePerStack);
    assert.throws(
        () => FeatureValue(fixture.missingId, fixture.missingValue),
        /noSuchFeature\.noSuchValue/,
    );
});
