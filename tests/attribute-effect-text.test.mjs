// An attribute's description states only what the live rules give, with the wording from config.
import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from './fixtures/attribute-effect-text.json' with { type: 'json' };
import { AttributeSenseLine } from '../src/model/attributeEffectText.js';

function lineOf(attributeId, source)
{
    const attribute = {
        id: attributeId,
        sense: fixture.attributes[attributeId],
    };

    return AttributeSenseLine(attribute, source);
}

function expectAll(cases, source)
{
    for (const [attributeId, expected] of Object.entries(cases))
    {
        assert.equal(lineOf(attributeId, source), expected, attributeId);
    }
}

test(fixture.titles.ratingsOn, () =>
{
    expectAll(fixture.expected.ratingsOn, { derivedStatRules: fixture.table });
});

test(fixture.titles.ratingsOff, () =>
{
    expectAll(fixture.expected.ratingsOff, {
        derivedStatRules: fixture.table,
        gameProfile: fixture.ratingsOffProfile,
    });
});

test(fixture.titles.scaling, () =>
{
    expectAll(fixture.expected.scaling, { derivedStatRules: fixture.table });
});

test(fixture.titles.cadence, () =>
{
    expectAll(fixture.expected.cadence, { derivedStatRules: fixture.table });
});

test(fixture.titles.none, () =>
{
    const source = {
        derivedStatRules: fixture.table,
        gameProfile: fixture.ratingsOffProfile,
    };

    assert.equal(lineOf(fixture.cases.none, source), fixture.attributes[fixture.cases.none]);
});

test(fixture.titles.disabled, () =>
{
    assert.ok(!lineOf(fixture.cases.disabled.attribute, { derivedStatRules: fixture.table })
        .includes(fixture.cases.disabled.absent));
});
