// Every field the Studio trigger gear panel writes passes content validation, and the hand
// glow field is the one the combat rules name, not a literal in the validator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { validateContent } from '../src/model/validate.js';
import fixture from './fixtures/trigger-gear-fields.json' with { type: 'json' };

function problemsOf(trigger)
{
    const card = {
        ...fixture.card,
        triggers: [trigger],
    };
    const bundle = {
        ...contentBundle,
        cards: [...contentBundle.cards, card],
        tagging: [
            ...contentBundle.tagging,
            ...fixture.tags.map(tagId => (
                {
                    family: fixture.tagFamily,
                    scope: '',
                    objectId: card.id,
                    tagId,
                }
            )),
        ],
    };
    return validateContent(bundle).errors.filter(error => error.path.includes(card.id));
}

test(fixture.titles.allFields, () =>
{
    assert.deepEqual(problemsOf(fixture.trigger), []);
});

test(fixture.titles.glow, () =>
{
    const flag = contentBundle.balance.combatRules.handGlow.triggerFlag;
    assert.equal(fixture.trigger[flag], true);
    const { [flag]: removed, ...without } = fixture.trigger;
    assert.deepEqual(problemsOf(without), []);
    assert.deepEqual(problemsOf({ ...without, [flag]: true }), []);
});

test(fixture.titles.unknown, () =>
{
    const errors = problemsOf({ ...fixture.trigger, [fixture.unknownField]: true });
    assert.equal(errors.length, 1);
});
