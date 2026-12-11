// A card tile's second line names the Card Type and shows CP only for a card a deck can hold.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    BuildGalleryEntries,
    EntriesOfKind,
} from '../tools/score-studio/studio/workspace/gallery/galleryEntries.js';
import fixture from './fixtures/workspace-gallery-card-type.json' with { type: 'json' };

test(fixture.title, () =>
{
    const source = {
        cards: fixture.cards,
        items: [],
        decks: [],
        loadouts: [],
        galleryOrder: {},
        classNameOf: classId => classId,
        cardPower: () => fixture.power,
        itemPower: () => 0,
        cardTypeName: () => fixture.typeName,
        cardScored: card => !fixture.unscoredIds.includes(card.id),
    };
    const entries = EntriesOfKind(BuildGalleryEntries(source), fixture.cardKind);
    for (const expected of fixture.cards)
    {
        const entry = entries.find(candidate => candidate.id === expected.id);
        assert.equal(entry.meta, expected.expectedMeta, expected.id);
        assert.equal(entry.typeText, expected.expectedTypeText, expected.id);
    }
});
