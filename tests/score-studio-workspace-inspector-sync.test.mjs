// What the workspace inspector shows after Studio redraws every view at once (a sync): the
// card and the item inspector render one after the other, and the last must not take over.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
globalThis.requestAnimationFrame ??= () => 0;
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { state, StudioUi } = await import('../tools/score-studio/studio/studioState.js');
const { InstallInspector } = await import(
  '../tools/score-studio/studio/workspace/inspector/inspectorInstall.js'
);
const { InspectedKind } = await import(
  '../tools/score-studio/studio/workspace/inspector/inspectorState.js'
);
const { GalleryKind } = await import('../tools/score-studio/workingContext.js');

const CARD_ID = 'fixture.card';
const ITEM_KEY = 'fixture.item';
const SYNC = { sync: true };

function install()
{
  state.cards = [{ id: CARD_ID, name: 'Fixture' }];
  state.items = [{ key: ITEM_KEY, name: 'Fixture blade' }];
  state.selectedCardId = CARD_ID;
  state.selectedItemKey = ITEM_KEY;
  return InstallInspector();
}

test('a card selection survives a sync while an item key is still set', () =>
{
  const remove = install();
  const inspector = StudioUi.workspaceInspectorUi;
  inspector.refresh();
  assert.equal(InspectedKind(), GalleryKind.Cards);
  inspector.refresh(SYNC);
  inspector.refreshItem(SYNC);
  assert.equal(InspectedKind(), GalleryKind.Cards, 'the item render of a sync keeps the card');
  remove();
});

test('selecting the item after the card still shows the item, and a sync keeps it', () =>
{
  const remove = install();
  const inspector = StudioUi.workspaceInspectorUi;
  inspector.refresh();
  inspector.refreshItem();
  assert.equal(InspectedKind(), GalleryKind.Items);
  inspector.refresh(SYNC);
  inspector.refreshItem(SYNC);
  assert.equal(InspectedKind(), GalleryKind.Items, 'the card render of a sync keeps the item');
  inspector.refresh();
  assert.equal(InspectedKind(), GalleryKind.Cards, 'clicking the same card again shows it');
  remove();
});
