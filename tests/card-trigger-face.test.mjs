import test from 'node:test';
import assert from 'node:assert/strict';
import { cardFaceProjection } from '../src/model/cardFaceProjection.js';

const def = {
    id: 'fixture.trigger.face',
    type: 'skill',
    effects: [
        {
            op: 'block',
            target: 'self',
            amount: 5,
        },
    ],
    keywords: [],
    tags: [],
};

function faceOf(text)
{
    return cardFaceProjection(def, { authoredHtml: text }).clauses.map(clause => clause.html);
}

test('a trigger sentence reads "On <event>:" on the face, a tag filter after it', () =>
{
    assert.deepEqual(faceOf('When you play a card: Gain 3 Block.'), ['On card: Gain 3 Block']);
    assert.deepEqual(
        faceOf('When you play a card, if the card is tagged ember: Gain 2 Block.'),
        ['On card: if the card is tagged ember: Gain 2 Block'],
    );
    assert.deepEqual(faceOf('When you take damage: Gain 5 Block.'), ['On damage: Gain 5 Block']);
});

test('the older comma forms keep their shortening', () =>
{
    assert.deepEqual(faceOf('When you lose HP, gain 2 Block.'), ['On HP loss: +2 Block']);
});
