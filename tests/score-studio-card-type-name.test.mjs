// The gallery subtitle names a card by its Card Type, not its base type.
import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from './fixtures/score-studio-card-type-name.json' with { type: 'json' };
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= fixture.location;
await import('../tools/score-studio/studio/cardEdit.js');
const { CardTypeNameOf } = await import('../tools/score-studio/studio/cardModel.js');

test(fixture.title, () =>
{
    for (const card of fixture.cards)
    {
        assert.equal(CardTypeNameOf(card), card.expected, card.id);
    }
});
