// Records by kind: what a kind's source lists, what a field takes, and how a record is added,
// edited and removed, with the game's own classes read-only.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { BoxArtOf, WithBoxArtOrCleared } = await import('../tools/score-studio/studio/boxArt/boxArtModel.js');
const { createCustomClass } = await import('../tools/score-studio/customDecks.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { KindOf } = await import('../tools/score-studio/studio/workspace/kinds/kindRegistry.js');
const {
    AddRecord,
    BuiltinRecordsOf,
    FieldValueFrom,
    FindRecord,
    HeldBy,
    IsBuiltinRecord,
    NewRecord,
    RecordName,
    RecordsOf,
    RefChoices,
    RegisterBuiltinRecords,
    RegisterRecordFactory,
    RemoveRecord,
    SetRecordField,
    UpdateRecord,
} = await import('../tools/score-studio/studio/workspace/kinds/kindRecords.js');

const CLASS = 'class';
const DECK = 'deck';
const BUILTIN = [{ id: 'reaver', name: 'Reaver' }];

function reset()
{
    state.customClasses = [];
    state.customDecks = [
        { id: 'deck-a', name: 'A', assignedClassId: 'reaver', cardIds: [] },
        { id: 'subclass-list.x', name: 'Hidden', assignedClassId: 'reaver', cardIds: [] },
    ];
    RegisterBuiltinRecords('classes', () => BUILTIN);
    RegisterRecordFactory('customClass', createCustomClass);
}

test('a kind lists its built-in records first, then its own, and hides the ones it names', () =>
{
    reset();
    AddRecord(CLASS, { id: 'custom_ash', name: 'Ashblade' });
    assert.deepEqual(RecordsOf(CLASS).map(row => row.id), ['reaver', 'custom_ash']);
    assert.deepEqual(RecordsOf(DECK).map(row => row.id), ['deck-a']);
    assert.equal(BuiltinRecordsOf(CLASS)[0].builtin, true);
});

test('a built-in record is found, named and refuses an edit', () =>
{
    reset();
    assert.equal(FindRecord(CLASS, 'reaver').name, 'Reaver');
    assert.equal(RecordName(CLASS, 'reaver'), 'Reaver');
    assert.equal(RecordName(CLASS, 'gone'), 'gone');
    assert.equal(IsBuiltinRecord(CLASS, 'reaver'), true);
    assert.equal(SetRecordField(CLASS, 'reaver', 'name', 'Other'), false);
});

test('an edit changes one field of one record and keeps the hidden records', () =>
{
    reset();
    assert.equal(SetRecordField(DECK, 'deck-a', 'assignedClassId', 'custom_ash'), true);
    assert.equal(state.customDecks.find(deck => deck.id === 'deck-a').assignedClassId, 'custom_ash');
    assert.equal(state.customDecks.length, 2);
});

test('removing a record takes only that record out of the list', () =>
{
    reset();
    AddRecord(CLASS, { id: 'custom_ash', name: 'Ashblade' });
    RemoveRecord(CLASS, 'custom_ash');
    assert.deepEqual(state.customClasses, []);
});

test('a class holds the decks that name it', () =>
{
    reset();
    const [decks] = KindOf(CLASS).tile.counts;
    assert.deepEqual(HeldBy(decks, { id: 'reaver' }, CLASS).map(row => row.id), ['deck-a']);
});

test('a ref field offers its kind\'s records, and a none choice when it allows one', () =>
{
    reset();
    const field = KindOf(DECK).fields.find(row => row.id === 'assignedClassId');
    const choices = RefChoices(field, 'None');
    assert.deepEqual(choices.map(row => row.value), ['', 'reaver']);
    assert.equal(choices[0].label, 'None');
});

test('a number is rounded into its range and a colour must be a hex code', () =>
{
    const [, maxHp, tint] = KindOf(CLASS).fields;
    assert.equal(FieldValueFrom(maxHp, '9'), maxHp.min);
    assert.equal(FieldValueFrom(maxHp, '999'), maxHp.max);
    assert.equal(FieldValueFrom(maxHp, '80.4'), 80);
    assert.equal(FieldValueFrom(maxHp, 'x'), null);
    assert.equal(FieldValueFrom(tint, ' #112233 '), '#112233');
    assert.equal(FieldValueFrom(tint, 'blue'), null);
});

test('a new class takes its defaults from the kind file and an id nothing holds', () =>
{
    reset();
    AddRecord(CLASS, NewRecord(CLASS, 'Ashblade'));
    const second = NewRecord(CLASS, 'Ashblade');
    assert.equal(second.maxHp, KindOf(CLASS).fields.find(row => row.id === 'maxHp').default);
    assert.notEqual(second.id, state.customClasses[0].id);
});

test('duplicating a class keeps its box art and crop', () =>
{
    reset();
    const boxArt = {
        source: 'image',
        asset: 'data:image/webp;base64,AAAA',
        width: 200,
        height: 100,
        focus: { x: 0.25, y: 0.75 },
        zoom: 1.5,
    };
    const source = {
        ...NewRecord(CLASS, 'Ashblade'),
        boxArt,
    };
    const copy = NewRecord(CLASS, 'Ashblade copy', source);
    assert.deepEqual(copy.boxArt, boxArt);
    assert.equal(NewRecord(CLASS, 'Plain').boxArt, undefined);
});

const CLEAR_ART_CLASS = 'fixture_class';
const CLEAR_ART_IMAGE = {
    source: 'image',
    asset: 'data:image/webp;base64,AAAA',
    width: 200,
    height: 100,
    focus: { x: 0.5, y: 0.5 },
    zoom: 1,
};

function artShown(id)
{
    return BoxArtOf(FindRecord(CLASS, id));
}

function registerArtClass()
{
    reset();
    RegisterBuiltinRecords('classes', () => [
        {
            id: CLEAR_ART_CLASS,
            name: 'Fixture',
            boxArt: CLEAR_ART_IMAGE,
        },
    ]);
}

test('clearing the art of a built-in class shows no art, and undo restores it', () =>
{
    registerArtClass();
    assert.deepEqual(artShown(CLEAR_ART_CLASS), CLEAR_ART_IMAGE);
    const before = structuredClone(state.customClasses);
    UpdateRecord(CLASS, CLEAR_ART_CLASS, record => WithBoxArtOrCleared(record, null));
    assert.equal(artShown(CLEAR_ART_CLASS), null);
    assert.equal(FindRecord(CLASS, CLEAR_ART_CLASS).builtin, true);
    state.customClasses = before;
    assert.deepEqual(artShown(CLEAR_ART_CLASS), CLEAR_ART_IMAGE);
});

test('clearing a user-picked image on a built-in class shows no art', () =>
{
    registerArtClass();
    const picked = {
        ...CLEAR_ART_IMAGE,
        asset: 'data:image/webp;base64,BBBB',
    };
    UpdateRecord(CLASS, CLEAR_ART_CLASS, record => WithBoxArtOrCleared(record, picked));
    assert.deepEqual(artShown(CLEAR_ART_CLASS), picked);
    UpdateRecord(CLASS, CLEAR_ART_CLASS, record => WithBoxArtOrCleared(record, null));
    assert.equal(artShown(CLEAR_ART_CLASS), null);
});

test('a copy of a cleared built-in class has no art', () =>
{
    registerArtClass();
    UpdateRecord(CLASS, CLEAR_ART_CLASS, record => WithBoxArtOrCleared(record, null));
    const copy = NewRecord(CLASS, 'Copy', FindRecord(CLASS, CLEAR_ART_CLASS));
    assert.equal(BoxArtOf(copy), null);
});
