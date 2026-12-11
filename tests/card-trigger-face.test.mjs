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

test('cards with structured triggers keep every trigger effect and limit clause in order', () =>
{
    const triggerDef = {
        ...def,
        triggers: [
            {
                on: 'cardPlayed',
                limitPerCombat: 2,
                do: [
                    { op: 'changeAttribute', target: 'self', attribute: 'strength', amount: 2, thisTurn: true },
                    { op: 'draw', amount: 1 },
                ],
            },
        ],
    };
    const onceText = 'Deal 6 damage. When you play a card: Gain 5 Block. Once per combat.';
    assert.deepEqual(
        cardFaceProjection(triggerDef, { authoredHtml: onceText }).clauses.map(clause => clause.html),
        ['Deal 6 damage', 'On card: Gain 5 Block. Once per combat'],
    );
    const multiText = 'Deal 6 damage. When you play a card: Gain +2 Strength this turn. Draw 1. Up to 2 times per combat.';
    assert.deepEqual(
        cardFaceProjection(triggerDef, { authoredHtml: multiText }).clauses.map(clause => clause.html),
        ['Deal 6 damage', 'On card: Gain +2 Strength this turn', 'Draw 1. Up to 2 times per combat'],
    );
});

test('a Power line keeps its trigger sentence whole on the face', () =>
{
    assert.deepEqual(
        faceOf('Power: At the end of your turn, gain 1 Block if you are in Defend stance.'),
        ['Power: At the end of your turn, gain 1 Block if you are in Defend stance'],
    );
    assert.deepEqual(
        faceOf('Power: When you play a card of the same stance as your last, gain 1 Block.'),
        ['Power: When you play a card of the same stance as your last, gain 1 Block'],
    );
});
