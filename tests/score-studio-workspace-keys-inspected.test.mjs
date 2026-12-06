// Delete, Duplicate and Copy JSON act on what the Inspector shows: a class, deck or loadout
// when one is inspected, not the card selected before it.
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
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { ClearTileActionHandlers, SetTileActionHandler } = await import('../tools/score-studio/studio/kit/tileActions.js');
const { ShowInspectedRecord, ShowInspectedKind } = await import('../tools/score-studio/studio/workspace/inspector/inspectorState.js');
const { DeleteInspected, DuplicateInspected, CopyInspectedJson } = await import('../tools/score-studio/studio/workspace/keys/keysInspected.js');
const handlers = await import('../tools/score-studio/studio/tileActionHandlers.json', { with: { type: 'json' } });

const { actions } = handlers.default;

test('with a class inspected, the shortcuts act on the class, not the selected card', () =>
{
  const seen = [];
  ClearTileActionHandlers();
  for (const name of [actions.delete, actions.duplicate, actions.copyJson])
  {
    SetTileActionHandler(name, payload => seen.push([name, payload.kind, payload.id]));
  }
  state.cards = [{ id: 'fixture.card', name: 'Fixture card' }];
  state.selectedCardId = 'fixture.card';
  state.customClasses = [{ id: 'custom_ash', name: 'Fixture class' }];
  ShowInspectedRecord('class', 'custom_ash');
  DeleteInspected();
  DuplicateInspected();
  CopyInspectedJson();
  assert.deepEqual(seen, [
    [actions.delete, 'class', 'custom_ash'],
    [actions.duplicate, 'class', 'custom_ash'],
    [actions.copyJson, 'class', 'custom_ash'],
  ]);
  ShowInspectedKind('cards');
  seen.length = 0;
  DeleteInspected();
  assert.deepEqual(seen, [[actions.delete, 'card', 'fixture.card']]);
  ClearTileActionHandlers();
});

test('a record deleted while inspected is no target for any shortcut', () =>
{
  const seen = [];
  ClearTileActionHandlers();
  for (const name of [actions.delete, actions.duplicate, actions.copyJson])
  {
    SetTileActionHandler(name, payload => seen.push([name, payload.kind, payload.id]));
  }
  state.customClasses = [{ id: 'custom_gone', name: 'Fixture gone' }];
  state.customDecks = [{ id: 'deck_gone', name: 'Fixture deck', cardIds: [] }];
  for (const [kind, id] of [['class', 'custom_gone'], ['deck', 'deck_gone']])
  {
    ShowInspectedRecord(kind, id);
    state.customClasses = [];
    state.customDecks = [];
    assert.equal(DeleteInspected(), false);
    assert.equal(DuplicateInspected(), false);
    assert.equal(CopyInspectedJson(), false);
  }
  assert.deepEqual(seen, []);
  ClearTileActionHandlers();
});
