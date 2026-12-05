// The workspace gallery: Studio's records become the mockup's rows (task 3.4 of
// docs/design/studio-mockup-port.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import gallery from '../tools/score-studio/studio/workspace/config/gallery.json' with { type: 'json' };
import galleryViews from '../tools/score-studio/studio/workspace/config/galleryViews.json' with { type: 'json' };
import { StudioText } from '../tools/score-studio/studioText.js';
import {
    BuildGalleryEntries,
    EntriesOfKind,
    InCustomOrder,
} from '../tools/score-studio/studio/workspace/gallery/galleryEntries.js';

const CLASS_NAMES = {
    starseer: 'Starseer',
    reaver: 'Reaver',
};
const COLORLESS = 'colorless';

function fixtureSource(overrides = {})
{
    return {
        cards: [
            { id: 'bolt', name: 'Astral Bolt', class: 'starseer', type: 'attack' },
            { id: 'acid', name: 'Acid Splash', class: COLORLESS, type: 'skill' },
            { id: 'cut', name: 'Rending Cut', class: 'reaver', type: 'attack' },
        ],
        items: [
            { key: 'weapon:sword', name: 'Vigil Blade', kind: 'weapon', rarity: 'rare', class: 'reaver' },
            { key: 'relic:vial', name: 'Venom Vial', kind: 'relic' },
        ],
        decks: [
            { id: 'deck-a', name: 'Starseer List', assignedClassId: 'starseer', cardIds: ['bolt', 'gone'] },
            { id: 'deck-b', name: 'New deck', cardIds: [] },
        ],
        loadouts: [
            { id: 'load-a', name: 'Reaver Gear', assignedClassId: 'reaver', itemKeys: ['weapon:sword'] },
        ],
        galleryOrder: {},
        classNameOf: classId => CLASS_NAMES[classId],
        cardPower: card => card.name.length,
        itemPower: item => item.name.length,
        ...overrides,
    };
}

test('rows come in section order: loadouts, decks, cards, equipment', () =>
{
    const kinds = BuildGalleryEntries(fixtureSource()).map(entry => entry.kind);
    assert.deepEqual(kinds, [
        'loadout',
        'deck',
        'deck',
        'card',
        'card',
        'card',
        'item',
        'item',
    ]);
});

test('a card row carries the mockup fields and the record', () =>
{
    const source = fixtureSource();
    const bolt = EntriesOfKind(BuildGalleryEntries(source), 'card')
        .find(entry => entry.id === 'bolt');
    assert.equal(bolt.name, 'Astral Bolt');
    assert.equal(bolt.cls, 'Starseer');
    assert.equal(bolt.classId, 'starseer');
    assert.equal(bolt.meta, 'Attack · CP 11');
    assert.equal(bolt.cp, 11);
    assert.equal(bolt.def, source.cards[0]);
});

test('a colorless card reads as Classless', () =>
{
    const acid = EntriesOfKind(BuildGalleryEntries(fixtureSource()), 'card')
        .find(entry => entry.id === 'acid');
    assert.equal(acid.cls, 'Classless');
    assert.equal(acid.meta, 'Skill · CP 11');
});

test('equipment shows its kind and rarity, and the kind alone without a rarity', () =>
{
    const items = EntriesOfKind(BuildGalleryEntries(fixtureSource()), 'item');
    assert.equal(items[0].id, 'weapon:sword');
    assert.equal(items[0].meta, 'Weapon · Rare');
    assert.equal(items[0].cls, 'Reaver');
    assert.equal(items[1].meta, 'Relic');
    assert.equal(items[1].cls, 'Classless');
});

test('a deck lists its card names and counts its cards', () =>
{
    const decks = EntriesOfKind(BuildGalleryEntries(fixtureSource()), 'deck');
    assert.deepEqual(decks[0].items, ['Astral Bolt', 'gone']);
    assert.equal(decks[0].meta, '2 cards');
    assert.equal(decks[0].cls, 'Starseer');
    assert.deepEqual(decks[1].items, []);
    assert.equal(decks[1].meta, '0 cards');
});

test('a loadout lists its gear and counts it', () =>
{
    const [loadout] = EntriesOfKind(BuildGalleryEntries(fixtureSource()), 'loadout');
    assert.deepEqual(loadout.items, ['Vigil Blade']);
    assert.equal(loadout.meta, '1 gear');
    assert.equal(loadout.cls, 'Reaver');
});

test('the saved custom order puts cards and gear first, in that order', () =>
{
    const source = fixtureSource({
        galleryOrder: {
            cards: ['cut', 'bolt'],
            items: ['relic:vial'],
        },
    });
    const entries = BuildGalleryEntries(source);
    const cardIds = EntriesOfKind(entries, 'card').map(entry => entry.id);
    const itemIds = EntriesOfKind(entries, 'item').map(entry => entry.id);
    assert.deepEqual(cardIds, ['cut', 'bolt', 'acid']);
    assert.deepEqual(itemIds, ['relic:vial', 'weapon:sword']);
});

test('InCustomOrder keeps rows as they are with no order', () =>
{
    const rows = [{ id: 'b' }, { id: 'a' }];
    assert.equal(InCustomOrder(rows, [], row => row.id), rows);
    assert.equal(InCustomOrder(rows, undefined, row => row.id), rows);
});

test('every text key the gallery builds at run time resolves to a word', () =>
{
    const keys = [
        ...gallery.kindOrder.map(kind => `workspaceGallery.badge.${kind}`),
        ...gallery.kindOrder.flatMap(kind => [
            `workspaceGallery.new.${kind}Label`,
            `workspaceGallery.new.${kind}Tip`,
        ]),
        ...galleryViews.list.order.map(column => `workspaceGallery.listHead.${column}`),
    ];
    for (const key of keys)
    {
        assert.notEqual(StudioText(key), key, key);
    }
});

test('the section order, the kinds and the New tiles agree', () =>
{
    const newTileKinds = Object.keys(gallery.newTiles).filter(key => !key.startsWith('$'));
    assert.deepEqual([...gallery.kindOrder].sort(), newTileKinds.sort());
    assert.deepEqual(gallery.faceKinds.filter(kind => !gallery.kindOrder.includes(kind)), []);
});

test('a card row carries the rank, whether it moved and its decks for the More filters', () =>
{
  const RANK = 'B';
  const BASELINE = 'C';
  const source = fixtureSource({
    cardRank: () => RANK,
    baselineRankOf: () => BASELINE,
    deckIdsOf: cardId => (cardId === 'bolt' ? ['deck-a'] : []),
  });
  const bolt = EntriesOfKind(BuildGalleryEntries(source), 'card')
    .find(entry => entry.id === 'bolt');
  assert.equal(bolt.rank, RANK);
  assert.equal(bolt.shifted, true);
  assert.deepEqual(bolt.deckIds, ['deck-a']);
});
