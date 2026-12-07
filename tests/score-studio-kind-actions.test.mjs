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
const {
    FindRecord,
    IsRecordEditable,
    RegisterBuiltinRecords,
    RegisterRecordFactory,
} = await import(
    '../tools/score-studio/studio/workspace/kinds/kindRecords.js'
);
const {
    ApplyRecordSection,
    HasPendingRecordEdits,
    IsRecordFieldChanged,
    StageRecordField,
    StagedRecordView,
    UndoRecordSection,
} = await import('../tools/score-studio/studio/workspace/inspector/recordSectionTools.js');
const { DocumentOf } = await import(
    '../tools/score-studio/studio/workspace/code/codeDocuments.js'
);
const { ConfigureKit } = await import(
    '../tools/score-studio/studio/workspace/kit/kitHost.js'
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
const CHARACTER = 'character';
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
    state.characterOverrides = [];
    state.customDecks = [
        { id: 'deck-a', name: 'A', assignedClassId: null, cardIds: [] },
        { id: 'deck-b', name: 'B', assignedClassId: null, cardIds: [] },
    ];
    RegisterBuiltinRecords('classes', () => [{ id: 'reaver', name: 'Reaver' }]);
    RegisterBuiltinRecords('characters', () => [
        {
            id: 'reaver',
            name: 'Reaver',
            art: 'reaver',
            classId: 'reaver',
            enemy: false,
            mode: 'built',
            tier: '',
            level: '1',
            gear: 'greatsword',
            deckEntries: '8',
        },
    ]);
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

test('characters are editable, stage edits with dynamic Apply/Undo, and update JSON on Apply', t =>
{
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const prevDoc = globalThis.document;
    globalThis.document = {
        getElementById: () => ({ disabled: false, classList: { remove() {}, toggle() {} }, textContent: '' }),
        querySelectorAll: () => [],
    };
    ConfigureKit({ toastsEnabled: false });
    try
    {
        reset();
        const reaver = FindRecord(CHARACTER, 'reaver');
        assert.equal(IsRecordEditable(CHARACTER, reaver), true);

        // Stage edits in IDENTITY and FLAGS sections — preview updates, committed JSON waits for Apply.
        assert.equal(StageRecordField(CHARACTER, 'reaver', 'identity', fieldOf(CHARACTER, 'name'), 'Ash Reaver'), true);
        assert.equal(HasPendingRecordEdits(CHARACTER, 'reaver', 'identity'), true);
        assert.equal(IsRecordFieldChanged(CHARACTER, 'reaver', 'identity', 'name'), true);
        assert.equal(StagedRecordView(CHARACTER, FindRecord(CHARACTER, 'reaver'), 'identity').name, 'Ash Reaver');
        assert.equal(FindRecord(CHARACTER, 'reaver').name, 'Reaver', 'unapplied edit stays staged');

        // Undo clears the staged edit before Apply.
        UndoRecordSection(CHARACTER, 'reaver', 'identity', 'Identity');
        assert.equal(HasPendingRecordEdits(CHARACTER, 'reaver', 'identity'), false);

        // Stage multiple fields and Apply — commits override and updates Code JSON immediately.
        assert.equal(StageRecordField(CHARACTER, 'reaver', 'identity', fieldOf(CHARACTER, 'name'), 'Ash Reaver'), true);
        assert.equal(StageRecordField(CHARACTER, 'reaver', 'flags', fieldOf(CHARACTER, 'enemy'), true), true);
        assert.equal(StageRecordField(CHARACTER, 'reaver', 'flags', fieldOf(CHARACTER, 'mode'), 'scripted'), true);
        assert.equal(ApplyRecordSection(CHARACTER, 'reaver', 'identity', 'Identity'), 1);
        assert.equal(ApplyRecordSection(CHARACTER, 'reaver', 'flags', 'Flags'), 2);
        assert.equal(HasPendingRecordEdits(CHARACTER, 'reaver', 'identity'), false);
        assert.equal(HasPendingRecordEdits(CHARACTER, 'reaver', 'flags'), false);

        const updated = FindRecord(CHARACTER, 'reaver');
        assert.equal(updated.name, 'Ash Reaver');
        assert.equal(updated.enemy, true);
        assert.equal(updated.mode, 'scripted');

        const doc = DocumentOf({ kind: CHARACTER, ref: 'reaver' });
        assert.equal(doc.writable, true);
        assert.match(doc.text, /"name": "Ash Reaver"/);
        assert.match(doc.text, /"enemy": true/);
        assert.match(doc.text, /"mode": "scripted"/);
        assert.match(doc.baselineText, /"name": "Reaver"/, 'baseline keeps original for diff highlights');

        // Direct Code JSON apply also writes through to the character record.
        const parsed = JSON.parse(doc.text);
        parsed.level = '5';
        const result = doc.apply(JSON.stringify(parsed, null, 2));
        assert.equal(result.problem, '');
        assert.equal(FindRecord(CHARACTER, 'reaver').level, '5');
        assert.equal(DeleteRecord(CHARACTER, 'reaver'), false, 'built-in character still cannot be deleted');
        t.mock.timers.tick(5000);
    }
    finally
    {
        ConfigureKit({ toastsEnabled: true });
        globalThis.document = prevDoc;
    }
});
