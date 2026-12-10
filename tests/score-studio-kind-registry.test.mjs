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
    FilterKindIds,
    GalleryKindLists,
    PickerContentTypes,
    SectionPanes,
    TileMenuKinds,
} from '../tools/score-studio/studio/workspace/kinds/kindViews.js';

const { kinds } = KindRegistry;
const ADDED_KIND = 'class';
const SECTION_PREFIX = 'C:';
const MENU_ACTIVE = 'setActive';
const MENU_AFTER = 'duplicate';
const LATER_KIND = 'character';
const KINDS_BEFORE = kinds.filter(kind => ![ADDED_KIND, LATER_KIND].includes(kind.id));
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
    assert.deepEqual(
        kinds.map(kind => kind.id),
        [LATER_KIND, ...golden.gallery.kindOrder.flatMap(id => (id === 'deck' ? [id, ADDED_KIND] : [id]))],
    );
    assert.equal(KindRegistry.byId.get('deck').tile.contentId, 'decks');
});

test('the type picker reads the same choices as before', () =>
{
    assert.deepEqual([ALL_TYPE, ...PickerContentTypes(KINDS_BEFORE)], golden.contentTypes);
});

test('the gallery kind lists equal the hand-kept ones', () =>
{
    const lists = GalleryKindLists(KINDS_BEFORE);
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
    const lists = ExplorerKindLists(KINDS_BEFORE);
    const { save, ...recordKinds } = golden.explorer.kinds;
    assert.equal(save, 'save');
    assert.deepEqual(lists.kinds, recordKinds);
    assert.deepEqual(lists.folders, golden.explorer.folders);
    assert.deepEqual([...lists.foldedByDefault].sort(), [...golden.explorer.foldedByDefault].sort());
});

const NAVIGATION_ENTRIES = ['goToJson', 'peekJson', 'goToCode', 'findReferences'];

// The navigation group (four entries and the separator after them) is newer than the golden.
function withoutNavigation(menus)
{
    return Object.fromEntries(Object.entries(menus).map(([id, menu]) =>
    {
        const entries = menu.entries.filter(entry => !NAVIGATION_ENTRIES.includes(entry));
        const at = menu.entries.indexOf(NAVIGATION_ENTRIES[0]);
        entries.splice(at, 1);
        return [id, { entries }];
    }));
}

test('each kind keeps its tile menu, and a deck gains Set as active deck list', () =>
{
    const menus = withoutNavigation(TileMenuKinds(KINDS_BEFORE));
    const deckBefore = golden.tileMenus.deck.entries;
    const at = deckBefore.indexOf(MENU_AFTER) + 1;
    const deckNow = [...deckBefore.slice(0, at), MENU_ACTIVE, ...deckBefore.slice(at)];
    assert.deepEqual(menus.deck.entries, deckNow);
    assert.deepEqual({ ...menus, deck: golden.tileMenus.deck }, golden.tileMenus);
});

test('the section panes and the filter types equal the hand-kept ones', () =>
{
    assert.deepEqual(SectionPanes(SECTION_PREFIX, KINDS_BEFORE), golden.panes.sectionPanes);
    assert.deepEqual(FilterKindIds(KINDS_BEFORE), golden.rowBFilter.kinds);
    assert.deepEqual(FilterKindIds(KINDS_BEFORE), golden.rowBFilter.shown);
    assert.deepEqual(FilterKindIds(KINDS_BEFORE), golden.panes.kinds);
});

test('a class follows the decks and counts the decks and loadouts that name it', () =>
{
    const kind = KindRegistry.byId.get(ADDED_KIND);
    assert.equal(kinds[kinds.indexOf(KindRegistry.byId.get('deck')) + 1], kind);
    assert.deepEqual(kind.tile.counts.map(count => count.kind), ['deck', 'loadout', LATER_KIND]);
    assert.deepEqual(kind.sections.map(section => section.id), ['basics', 'holds']);
});

test('a deck and a loadout give themselves to a class through a Class field', () =>
{
    for (const id of ['deck', 'loadout'])
    {
        const field = KindRegistry.byId.get(id).fields.find(row => row.type === 'ref');
        assert.equal(field.kind, ADDED_KIND);
        assert.equal(field.id, 'assignedClassId');
    }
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
        saveFiles: [{ name: 'decks', path: 'games/ashenspire/content/studio/decks.json' }],
        cards: [{ id: 'bolt', name: 'Astral Bolt', changed: true }],
        items: [{ key: 'weapon:sword', name: 'Vigil Blade', changed: false }],
        decks: golden.records.decks,
        decksChanged: true,
        loadouts: golden.records.loadouts,
        loadoutsChanged: false,
    });
    assert.deepEqual(files, golden.explorerFiles);
});

test('a class row counts the decks and loadouts that name it and lists their names', () =>
{
    const decks = [
        { id: 'deck-a', name: 'Starseer List', assignedClassId: 'custom_ash', cardIds: [] },
        { id: 'deck-b', name: 'Other', cardIds: [] },
    ];
    const loadouts = [
        { id: 'load-a', name: 'Ash Gear', assignedClassId: 'custom_ash', itemKeys: [] },
    ];
    const classes = [
        { id: 'reaver', name: 'Reaver', builtin: true, starterDecks: 1, starterLoadouts: 2 },
        { id: 'custom_ash', name: 'Ashblade', tint: '#7aa2f7' },
    ];
    const source = {
        ...golden.records,
        decks,
        loadouts,
        classes,
        recordsOf: kind => ({ deck: decks, loadout: loadouts })[kind] ?? [],
        galleryOrder: {},
        classNameOf: classId => CLASS_NAMES[classId],
        cardPower: card => card.name.length,
        itemPower: item => item.name.length,
    };
    const rows = BuildGalleryEntries(source).filter(row => row.kind === ADDED_KIND);
    assert.deepEqual(rows.map(row => row.id), ['reaver', 'custom_ash']);
    assert.equal(rows[0].meta, 'Built in · 1 deck (1 starter) · 2 loadouts (2 starter) · 0 characters');
    assert.equal(rows[1].meta, 'Custom · 1 deck · 1 loadout · 0 characters');
    assert.deepEqual(rows[1].items, ['Starseer List', 'Ash Gear']);
    assert.equal(rows[1].cls, 'Ashblade');
    assert.equal(rows[1].metaOnly, true);
    assert.equal(rows[0].builtin, true);
});
