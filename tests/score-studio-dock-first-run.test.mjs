// First run in the dock: no saved layout gives the Default layout, and the old kit and
// Properties settings are left in storage untouched (nothing is migrated or deleted).
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { fakeStudioPage, emptyStorage, startWorkspace } from './helpers/dock-workspace-fixture.mjs';

const OLD_KEYS = {
  'ashenspire:scoreStudioDockLayout:v1': JSON.stringify({ mode: 'float', x: 40, y: 60 }),
  'ashenspire:scoreStudioEditorDocked': 'false',
  'ashenspire:studioInspectorW': '512',
};

function storageWithOldKeys()
{
  const storage = emptyStorage();
  for (const [key, value] of Object.entries(OLD_KEYS))
  {
    storage.setItem(key, value);
  }
  return storage;
}

test('a user with no saved dock layout and old kit settings gets the Default layout', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(storageWithOldKeys());
    const zoneOf = (pane) => started.layout.ZoneOf(started.layout.FindGroup(pane).id);
    assert.equal(zoneOf('cards'), 'center');
    for (const pane of ['properties', 'deploy'])
    {
      assert.equal(zoneOf(pane), 'right', pane);
    }
    for (const pane of ['effects', 'sandbox', 'play'])
    {
      assert.equal(zoneOf(pane), 'bottom', pane);
    }
    assert.equal(started.layout.autoHide.bottom, true, 'the bottom edge is auto-hidden');
    assert.equal(started.layout.IsHidden('items'), true, 'Items is closed, reopenable from Window');
    assert.notEqual(
      started.layout.FindGroup('properties').id,
      started.layout.FindGroup('deploy').id,
      'two groups in a stack, not one group',
    );
    started.Teardown();
  });
});

test('the old kit and Properties settings stay in storage, unchanged, through a build and a teardown', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const storage = storageWithOldKeys();
    const started = startWorkspace(storage);
    started.Teardown();
    for (const [key, value] of Object.entries(OLD_KEYS))
    {
      assert.equal(storage.getItem(key), value, key);
    }
  });
});
