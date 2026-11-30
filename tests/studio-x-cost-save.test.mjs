// Studio's cost normalizer keeps an X card's X, so a Studio Save writes X back, not 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { IsXCostCard, NormalizeStudioCosts } from '../tools/score-studio/studio/chargedCosts.js';
import { registries } from '../tools/score-studio/studio/studioCore.js';
import {
    StudioSaveData,
    StudioSaveDocument,
    StudioSaveFileNames,
} from '../tools/score-studio/studioSaveFiles.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-x-cost-save.json', import.meta.url));
const TEXT_ENCODING = 'utf8';
const Case = JSON.parse(readFileSync(FIXTURE_PATH, TEXT_ENCODING));

function xCards()
{
    return registries.cards
        .all()
        .filter(IsXCostCard);
}

function normalizedCopy(card)
{
    const copy = structuredClone(card);
    NormalizeStudioCosts(copy);
    return copy;
}

function savedCards(cards)
{
    const document = StudioSaveDocument(
        StudioSaveFileNames.Cards,
        {
            cards,
            removedCardIds: [],
        },
        Case.savedAt,
    );
    const reloaded = JSON.parse(JSON.stringify(document));
    return StudioSaveData(StudioSaveFileNames.Cards, reloaded).cards;
}

test('normalizing and saving each shipped X card keeps its cost X', () =>
{
    const shippedXCards = xCards();
    assert.ok(shippedXCards.length > 0, 'the shipped game has X cards to cover');
    for (const card of savedCards(shippedXCards.map(normalizedCopy)))
    {
        const shipped = registries.cards.get(card.id);
        assert.ok(IsXCostCard(card), `${card.id} keeps cost X after a Save`);
        assert.equal(
            card.staminaCost,
            shipped.staminaCost,
            `${card.id} keeps its authored SP field`,
        );
    }
});
