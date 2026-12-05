import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { validateContent } from '../src/model/validate.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const CARD_TAG_FAMILY = 'card';
const BAD_EVENT = 'notAnEvent';

function bundleWith(card)
{
    const tagRows = fixture.tags.map(tagId => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId: card.id,
            tagId,
        }
    ));
    return {
        ...contentBundle,
        cards: [
            ...contentBundle.cards,
            card,
        ],
        tagging: [
            ...contentBundle.tagging,
            ...tagRows,
        ],
    };
}

function triggerErrors(card)
{
    const result = validateContent(bundleWith(card));
    return result.errors.filter(error => error.path.includes(card.id));
}

test('a card with a valid triggers list validates', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    assert.deepEqual(triggerErrors(watch), []);
});

test('a card trigger with an unknown event is refused by the relic checker', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const broken = {
        ...watch,
        triggers: [
            {
                ...watch.triggers[0],
                on: BAD_EVENT,
            },
        ],
    };
    const errors = triggerErrors(broken);
    assert.ok(errors.some(error => error.path.endsWith('triggers[0].on')), JSON.stringify(errors));
});

test('a card trigger with an unknown field is refused', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const broken = {
        ...watch,
        triggers: [
            {
                ...watch.triggers[0],
                bogus: true,
            },
        ],
    };
    assert.ok(triggerErrors(broken).some(error => error.path.endsWith('triggers[0].bogus')));
});
