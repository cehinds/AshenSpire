// File > New deck (blank, from selected cards, copy of a deck) and Save deck as.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DeckFileUi } from '../tools/score-studio/deckFileUi.js';
import {
    DeckSource,
    NewDeckFrom,
    SaveDeckAs,
} from '../tools/score-studio/deckFileActions.js';

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/score-studio-deck-file.json', import.meta.url), 'utf8'),
);

function freshState()
{
    return structuredClone(fixture.state);
}

test('a blank deck takes the name and the optional class', () =>
{
    const state = freshState();
    const created = NewDeckFrom(state, {
        name: 'Fresh',
        classId: fixture.classId,
        source: DeckSource.blank,
    });
    assert.equal(created.deck.name, 'Fresh');
    assert.deepEqual(created.deck.cardIds, []);
    assert.equal(created.deck.assignedClassId, fixture.classId);
    assert.equal(created.customDecks.length, state.customDecks.length + 1);
    assert.equal(state.customDecks.length, 1, 'the state is not changed');
});

test('a deck from selected cards holds exactly those cards', () =>
{
    const created = NewDeckFrom(freshState(), {
        name: 'Picked',
        source: DeckSource.selection,
        selectedIds: fixture.selectedIds,
    });
    assert.deepEqual(created.deck.cardIds, fixture.selectedIds);
    assert.equal(created.deck.assignedClassId, null);
    assert.equal(created.customDecks.at(-1), created.deck);
});

test('a copy of a custom deck and of a built-in list keeps their cards', () =>
{
    const customCopy = NewDeckFrom(freshState(), {
        name: 'Copy',
        source: DeckSource.copy,
        copyDeckId: 'custom.one',
    });
    assert.deepEqual(customCopy.deck.cardIds, ['core.a']);
    const builtInCopy = NewDeckFrom(freshState(), {
        name: 'All copy',
        source: DeckSource.copy,
        copyDeckId: fixture.builtInDeckId,
        classId: fixture.classId,
    });
    assert.deepEqual(builtInCopy.deck.cardIds, ['core.a', 'core.b']);
    assert.equal(builtInCopy.deck.assignedClassId, fixture.classId);
});

test('Save deck as copies the open deck under a free name, built-ins included', () =>
{
    const state = freshState();
    const copy = SaveDeckAs(state, 'custom.one', 'My deck');
    assert.equal(copy.deck.name, 'My deck 2');
    assert.deepEqual(copy.deck.cardIds, ['core.a']);
    assert.notEqual(copy.deck.id, 'custom.one');
    assert.equal(state.customDecks.length, 1);
    const fromBuiltIn = SaveDeckAs(state, fixture.builtInDeckId, 'Everything');
    assert.deepEqual(fromBuiltIn.deck.cardIds, ['core.a', 'core.b']);
    assert.throws(() => SaveDeckAs(state, 'missing', 'x'));
});

function dialogHarness(formValues)
{
    const state = freshState();
    const calls = {
        notices: [],
        adopted: [],
        views: 0,
    };
    const ui = new DeckFileUi(
        {
            state,
            workspace: { adoptDeck: (created) => calls.adopted.push(created) },
            selectedCardIds: () => [],
            activeDeckId: () => 'custom.one',
            showDecksView: () => { calls.views += 1; },
            save: () => null,
            isDecksUnsaved: () => true,
            toast: () => {},
            notify: async (message) => calls.notices.push(message),
        },
        {
            renderNew: () => null,
            renderSaveAs: () => null,
            show: async () => ({
                value: 'create',
                formData: new Map(Object.entries(formValues)),
            }),
        },
    );
    return {
        ui,
        calls,
    };
}

test('the New deck dialog path makes a copy, and a missing source shows a notice', async () =>
{
    const good = dialogHarness({
        name: 'From dialog',
        source: DeckSource.copy,
        copyDeckId: 'custom.one',
    });
    await good.ui.OpenNew();
    assert.equal(good.calls.adopted.length, 1);
    assert.deepEqual(good.calls.adopted[0].deck.cardIds, ['core.a']);
    assert.equal(good.calls.views, 1);
    const missing = dialogHarness({
        name: 'Nothing to copy',
        source: DeckSource.copy,
        copyDeckId: null,
    });
    await missing.ui.OpenNew();
    assert.equal(missing.calls.adopted.length, 0);
    assert.equal(missing.calls.notices.length, 1);
});
