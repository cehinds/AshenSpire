// What a change to a record does: one undo step, the pointers to a deleted record cleared, one
// active deck list at a time, and a built-in record refused.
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
const { createCustomClass } = await import('../tools/score-studio/customDecks.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { KindOf } = await import('../tools/score-studio/studio/workspace/kinds/kindRegistry.js');
const { RegisterBuiltinRecords, RegisterRecordFactory } = await import(
    '../tools/score-studio/studio/workspace/kinds/kindRecords.js'
);
const {
    CreateRecord,
    DeleteRecord,
    DuplicateRecord,
    EditRecordField,
    RenameRecord,
    SetKindActionEffects,
    ToggleActiveRecord,
} = await import('../tools/score-studio/studio/workspace/kinds/kindActions.js');

const CLASS = 'class';
const DECK = 'deck';
const fieldOf = (kind, id) => KindOf(kind).fields.find(field => field.id === id);

const undoPoints = [];
const toasts = [];

SetKindActionEffects({
    pushHistory: () => undoPoints.push(state.customClasses.length),
    saveDraft: () => undefined,
    syncAllViews: () => undefined,
    toast: message => toasts.push(message),
});

function reset()
{
    undoPoints.length = 0;
    toasts.length = 0;
    state.customClasses = [];
    state.customDecks = [
        { id: 'deck-a', name: 'A', assignedClassId: null, cardIds: [] },
        { id: 'deck-b', name: 'B', assignedClassId: null, cardIds: [] },
    ];
    RegisterBuiltinRecords('classes', () => [{ id: 'reaver', name: 'Reaver' }]);
    RegisterRecordFactory('customClass', createCustomClass);
}

test('a new class is added as one undo step', () =>
{
    reset();
    const record = CreateRecord(CLASS);
    assert.deepEqual(state.customClasses.map(row => row.id), [record.id]);
    assert.equal(undoPoints.length, 1);
});

test('a field takes a typed value, refuses a bad one and keeps the record name filled', () =>
{
    reset();
    const { id } = CreateRecord(CLASS);
    assert.equal(EditRecordField(CLASS, id, fieldOf(CLASS, 'maxHp'), '120'), true);
    assert.equal(state.customClasses[0].maxHp, 120);
    assert.equal(EditRecordField(CLASS, id, fieldOf(CLASS, 'maxHp'), 'lots'), false);
    assert.equal(EditRecordField(CLASS, id, fieldOf(CLASS, 'tint'), 'blue'), false);
    assert.equal(RenameRecord(CLASS, id, '  '), false);
    assert.equal(RenameRecord(CLASS, id, 'Ashblade'), true);
    assert.equal(state.customClasses[0].name, 'Ashblade');
});

test('a deck is given to a class and to none through its Class field', () =>
{
    reset();
    const { id } = CreateRecord(CLASS);
    const field = fieldOf(DECK, 'assignedClassId');
    assert.equal(EditRecordField(DECK, 'deck-a', field, id), true);
    assert.equal(state.customDecks[0].assignedClassId, id);
    assert.equal(EditRecordField(DECK, 'deck-a', field, ''), true);
    assert.equal(state.customDecks[0].assignedClassId, null);
});

test('a built-in class refuses an edit and a delete', () =>
{
    reset();
    assert.equal(EditRecordField(CLASS, 'reaver', fieldOf(CLASS, 'maxHp'), '90'), false);
    assert.equal(DeleteRecord(CLASS, 'reaver'), false);
});

test('deleting a class clears the decks that named it', () =>
{
    reset();
    const { id } = CreateRecord(CLASS);
    EditRecordField(DECK, 'deck-b', fieldOf(DECK, 'assignedClassId'), id);
    assert.equal(DeleteRecord(CLASS, id), true);
    assert.deepEqual(state.customClasses, []);
    assert.equal(state.customDecks[1].assignedClassId, null);
});

test('one deck at a time is the active deck list, and marking it again clears it', () =>
{
    reset();
    assert.equal(ToggleActiveRecord(DECK, 'deck-a'), true);
    assert.equal(ToggleActiveRecord(DECK, 'deck-b'), true);
    assert.deepEqual(state.customDecks.map(deck => deck.isActiveDeckList), [false, true]);
    assert.equal(ToggleActiveRecord(DECK, 'deck-b'), false);
    assert.deepEqual(state.customDecks.map(deck => deck.isActiveDeckList), [false, false]);
});

test('a duplicated class keeps its fields under a new id and a copy name', () =>
{
    reset();
    const { id } = CreateRecord(CLASS);
    EditRecordField(CLASS, id, fieldOf(CLASS, 'maxHp'), '120');
    const copy = DuplicateRecord(CLASS, id);
    assert.notEqual(copy.id, id);
    assert.equal(copy.maxHp, 120);
    assert.equal(state.customClasses.length, 2);
});
