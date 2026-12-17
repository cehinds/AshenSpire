// kit/numberField parses, rounds and clamps typed number fields from studioSettings.json rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ParseNumberField,
    ReadNumberFields,
} from '../tools/score-studio/studio/kit/numberField.js';
import { StudioSettings } from '../tools/score-studio/studio/kit/studioConfig.js';

test('ParseNumberField handles blank, non-finite, rounding and min/max clamping', () =>
{
    assert.equal(ParseNumberField('', { round: true }), null);
    assert.equal(ParseNumberField('   ', { round: true }), null);
    assert.equal(ParseNumberField(null, { round: true }), null);
    assert.equal(ParseNumberField(undefined, { round: true }), null);
    assert.equal(ParseNumberField(true, { round: true }), null);
    assert.equal(ParseNumberField(false, { round: true }), null);
    assert.equal(ParseNumberField('abc', { round: true }), null);
    assert.equal(ParseNumberField(Infinity, { round: true }), null);
    assert.equal(ParseNumberField(-Infinity, { round: true }), null);
    assert.equal(ParseNumberField(NaN, { round: true }), null);
    assert.equal(Object.is(ParseNumberField('-0.4', { round: true }), 0), true);
    assert.equal(ParseNumberField('3.6', { round: true }), 4);
    assert.equal(ParseNumberField('3.6', { round: false }), 3.6);
    assert.equal(ParseNumberField('-2.4', {
        round: true,
        min: 0,
    }), 0);
    assert.equal(ParseNumberField('150', {
        min: 0,
        max: 99,
    }), 99);
});

test('ReadNumberFields applies card and item override rules from studioSettings.json', () =>
{
    assert.deepEqual(
        ReadNumberFields(
            {
                rank: '-1.6',
                cp: '12.5',
            },
            StudioSettings.overrides.card,
        ),
        {
            rank: -2,
            cp: 12.5,
        },
    );
    assert.deepEqual(
        ReadNumberFields(
            {
                rank: '-1.6',
                cp: '12.5',
            },
            StudioSettings.overrides.item,
        ),
        {
            rank: 0,
            cp: 13,
        },
    );
    assert.deepEqual(
        ReadNumberFields(
            {
                rank: '',
                cp: '',
            },
            StudioSettings.overrides.card,
        ),
        {},
    );
    assert.deepEqual(ReadNumberFields(null, StudioSettings.overrides.card), {});
    assert.deepEqual(
        ReadNumberFields({ toString: '5.6' }, StudioSettings.overrides.card),
        { toString: 5.6 },
    );
});
