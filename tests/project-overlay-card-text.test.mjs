// A card whose text was typed by hand in Studio keeps every field it was saved with when the
// project deploys it into the game's card file.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    MergedPackCardsText,
    PackCardDataProblem,
} from '../tools/score-studio-pack-cards.mjs';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE_NAME = 'project-overlay-card-text.json';

const cases = ReadTestFixture(FIXTURE_NAME);

function typedTextData()
{
    return {
        cards: [
            {
                id: cases.cardId,
                set: cases.cardFields,
                unset: [],
            },
        ],
        removedCardIds: [],
    };
}

test('a typed card text passes the deploy check', () =>
{
    assert.equal(PackCardDataProblem(typedTextData()), null);
});

test('a typed card text reaches the deployed card with its as-typed flag', () =>
{
    const deployed = JSON.parse(MergedPackCardsText(cases.packText, typedTextData()));
    const card = deployed.find((candidate) => candidate.id === cases.cardId);

    assert.equal(card.textTemplate, cases.typedText);
    assert.equal(card.customFaceText, true);
});
