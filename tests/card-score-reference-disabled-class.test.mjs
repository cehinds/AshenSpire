// A project that removes a class still prices and previews that class's cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CardScoreReferenceContext } from '../src/model/cardMechanicalProjection.js';
import fixture from './fixtures/card-score-reference-disabled-class.json' with { type: 'json' };

function registriesDisabling(canonical, classId)
{
    const { gameProfile } = canonical;
    const disabledRules = {
        ...gameProfile.content[fixture.disabledKey],
        [fixture.disabledField]: [classId],
    };
    return {
        ...canonical,
        gameProfile: {
            ...gameProfile,
            content: {
                ...gameProfile.content,
                [fixture.disabledKey]: disabledRules,
            },
        },
    };
}

test(fixture.titles.disabled, () =>
{
    const canonical = CardScoreReferenceContext(fixture.card).registries;
    const registries = registriesDisabling(canonical, fixture.card.class);

    const reference = CardScoreReferenceContext(fixture.card, { registries });

    assert.equal(reference.rules.class, fixture.card.class);
});

test(fixture.titles.missing, () =>
{
    const canonical = CardScoreReferenceContext(fixture.card).registries;
    const { gameProfile } = canonical;
    const attributes = { ...gameProfile.content[fixture.attributesKey] };
    delete attributes[fixture.card.class];
    const registries = {
        ...canonical,
        gameProfile: {
            ...gameProfile,
            content: {
                ...gameProfile.content,
                [fixture.attributesKey]: attributes,
            },
        },
    };

    const reference = CardScoreReferenceContext(fixture.card, { registries });

    assert.ok(Object.keys(attributes).includes(reference.rules.class));
});
