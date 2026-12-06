// kit/features encodes and parses feature values (effect:/status:/kw:/tag:) from config.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    APPLY_STATUS_OP,
    FeatureKind,
    FeaturePrefix,
    FeatureValue,
    NormalizeFeatureKind,
    ParseFeatureValue,
    StripFeaturePrefix,
} from '../tools/score-studio/studio/kit/features.js';

test('FeatureValue and ParseFeatureValue round-trip all feature kinds and reject unknowns', () =>
{
    assert.equal(APPLY_STATUS_OP, 'applyStatus');
    assert.equal(FeatureValue(FeatureKind.effect, 'damage'), 'effect:damage');
    assert.equal(FeatureValue(FeatureKind.status, 'bleed'), 'status:bleed');
    assert.equal(FeatureValue(FeatureKind.keyword, 'exhaust'), 'kw:exhaust');
    assert.equal(FeatureValue(FeaturePrefix.keyword, 'retain'), 'kw:retain');
    assert.equal(FeatureValue(FeatureKind.tag, 'targeting:area'), 'tag:targeting:area');

    assert.deepEqual(ParseFeatureValue('kw:exhaust'), {
        kind: FeatureKind.keyword,
        prefix: FeaturePrefix.keyword,
        id: 'exhaust',
    });
    assert.deepEqual(ParseFeatureValue('tag:targeting:area'), {
        kind: FeatureKind.tag,
        prefix: FeaturePrefix.tag,
        id: 'targeting:area',
    });
    assert.equal(ParseFeatureValue(''), null);
    assert.equal(ParseFeatureValue('effect:'), null);
    assert.equal(ParseFeatureValue('constructor:bad'), null);
    assert.equal(ParseFeatureValue('unknown:foo'), null);
    assert.throws(() => FeatureValue('bogus', 'x'), /unknown/i);
});

test('NormalizeFeatureKind and StripFeaturePrefix handle canonical kinds and prefixes', () =>
{
    assert.equal(NormalizeFeatureKind('kw'), FeatureKind.keyword);
    assert.equal(NormalizeFeatureKind('keyword'), FeatureKind.keyword);
    assert.equal(NormalizeFeatureKind('cost'), FeatureKind.cost);
    assert.equal(NormalizeFeatureKind('constructor'), null);
    assert.equal(StripFeaturePrefix('tag:targeting:area', FeatureKind.tag), 'targeting:area');
    assert.equal(StripFeaturePrefix('plain', FeatureKind.tag), 'plain');
});
