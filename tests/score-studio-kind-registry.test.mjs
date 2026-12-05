// The kind registry: kind files load and validate, and what the gallery, explorer and tile menus
// read of the card, item, deck and loadout kinds equals what they read before the kinds were data.
import test from 'node:test';
import assert from 'node:assert/strict';
import golden from './fixtures/studio-kind-golden.json' with { type: 'json' };
import { KindRegistry, LoadKindRegistry, ValidateKinds } from '../tools/score-studio/studio/workspace/kinds/kindRegistry.js';
import { BuildGalleryEntries } from '../tools/score-studio/studio/workspace/gallery/galleryEntries.js';
import { ExplorerFiles } from '../tools/score-studio/studio/workspace/explorer/explorerModel.js';
import {
    ExplorerKindLists,
    GalleryKindLists,
    PickerContentTypes,
    TileMenuKinds,
} from '../tools/score-studio/studio/workspace/kinds/kindViews.js';

const { kinds } = KindRegistry;
const NOTE_KEY = 'note';
const CLASS_NAMES = {
    starseer: 'Starseer',
    reaver: 'Reaver',
};
const ALL_TYPE = golden.contentTypes.find(type => type.tileKind === null);

function kindFile(id, sections, picker, extra = {})
{
    return {
        id,
        order: { sections, picker },
        source: { list: id },
        tile: { contentId: id, typeKey: id },
        explorer: { folder: id },
        actions: { new: null, menu: [] },
        ...extra,
    };
}

test('the registry loads every kind file in section order', () =>
{
    assert.deepEqual(kinds.map(kind => kind.id), golden.gallery.kindOrder);
    assert.equal(KindRegistry.byId.get('deck').tile.contentId, 'decks');
});

test('the type picker reads the same choices as before', () =>
{
    assert.deepEqual([ALL_TYPE, ...PickerContentTypes()], golden.contentTypes);
});

test('the gallery kind lists equal the hand-kept ones', () =>
{
    const lists = GalleryKindLists();
    assert.deepEqual(lists.kinds, golden.gallery.kinds);
    assert.deepEqual(lists.kindOrder, golden.gallery.kindOrder);
    assert.deepEqual(lists.orderKeys, golden.gallery.orderKeys);
    assert.deepEqual(lists.newTiles, golden.gallery.newTiles);
    assert.deepEqual(lists.sizedKinds, golden.gallery.cardSizedKinds.kinds);
    assert.deepEqual(lists.faceKinds, golden.gallery.faceKinds);
    assert.deepEqual(lists.galleryKinds, golden.gallery.galleryKinds);
});

test('the explorer kinds, folders and folded folders equal the hand-kept ones', () =>
{
    const lists = ExplorerKindLists();
    const { save, ...recordKinds } = golden.explorer.kinds;
    assert.equal(save, 'save');
    assert.deepEqual(lists.kinds, recordKinds);
    assert.deepEqual(lists.folders, golden.explorer.folders);
    assert.deepEqual([...lists.foldedByDefault].sort(), [...golden.explorer.foldedByDefault].sort());
});

test('each kind keeps its tile menu', () =>
{
    assert.deepEqual(TileMenuKinds(), golden.tileMenus);
});

test('a kind file with no source is refused', () =>
{
    const { source, ...broken } = kindFile('card', 1, 1);
    assert.throws(() => ValidateKinds([broken]), /no source/);
});

test('two kinds may not share an id or a position', () =>
{
    assert.throws(
        () => ValidateKinds([kindFile('a', 1, 1), kindFile('a', 2, 2)]),
        /share the id/,
    );
    assert.throws(
        () => ValidateKinds([kindFile('a', 1, 1), kindFile('b', 1, 2)]),
        /share sections position 1/,
    );
});

test('a count or a field that points at a missing kind is refused', () =>
{
    const counting = kindFile('a', 1, 1, { tile: { contentId: 'a', typeKey: 'a', counts: [{ kind: 'gone' }] } });
    assert.throws(() => ValidateKinds([counting]), /not a kind/);
});

test('a loader reads the index, then each kind file it names', async () =>
{
    const files = {
        'mem:/index.json': { [NOTE_KEY]: 'x', kinds: ['b', 'a'] },
        'mem:/a.json': kindFile('a', 2, 2),
        'mem:/b.json': kindFile('b', 1, 1),
    };
    const registry = await LoadKindRegistry(async url => files[url], new URL('mem:/'));
    assert.deepEqual(registry.kinds.map(kind => kind.id), ['b', 'a']);
});

test('the gallery rows of the four kinds equal the rows built before the kinds were data', () =>
{
    const source = {
        ...golden.records,
        galleryOrder: {},
        classNameOf: classId => CLASS_NAMES[classId],
        cardPower: card => card.name.length,
        itemPower: item => item.name.length,
    };
    const rows = BuildGalleryEntries(source).map(row => ({
        kind: row.kind,
        id: row.id,
        name: row.name,
        classId: row.classId,
        cls: row.cls,
        meta: row.meta,
        cp: row.cp,
        items: row.items,
        typeText: row.typeText,
        rarity: row.rarity,
        boxArt: row.boxArt ?? null,
        effect: row.effectOf(),
    }));
    assert.deepEqual(JSON.parse(JSON.stringify(rows)), golden.galleryEntries);
});

test('the explorer files of the four kinds equal the files listed before the kinds were data', () =>
{
    const files = ExplorerFiles({
        saveFiles: [{ name: 'decks', path: 'content/source/studio/decks.json' }],
        cards: [{ id: 'bolt', name: 'Astral Bolt', changed: true }],
        items: [{ key: 'weapon:sword', name: 'Vigil Blade', changed: false }],
        decks: golden.records.decks,
        decksChanged: true,
        loadouts: golden.records.loadouts,
        loadoutsChanged: false,
    });
    assert.deepEqual(files, golden.explorerFiles);
});
