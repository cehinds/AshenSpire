// First run in the dock: no saved layout gives the Default layout, and the old kit and
// Properties settings are left in storage untouched (nothing is migrated or deleted).
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { fakeStudioPage, memoryStorage, startWorkspace } from './helpers/dock-workspace-fixture.mjs';

const OLD_KEYS = {
  'ashenspire:scoreStudioDockLayout:v1': JSON.stringify({ mode: 'float', x: 40, y: 60 }),
  'ashenspire:scoreStudioEditorDocked': 'false',
  'ashenspire:studioInspectorW': '512',
};

function storageWithOldKeys()
{
  const storage = memoryStorage();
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
    for (const pane of ['properties', 'deploy'])
    {
      assert.equal(started.layout.ZoneOf(started.layout.FindGroup(pane).id), 'right', pane);
    }
    const propertiesAt = started.layout.FindGroup('properties');
    const deployAt = started.layout.FindGroup('deploy');
    const stack = started.layout.ParentOf?.(propertiesAt.id) ?? null;
    assert.notEqual(propertiesAt.id, deployAt.id, 'two groups in a stack, not one group');
    assert.ok(stack === null || stack.children.includes(deployAt.id));
    for (const pane of ['cards', 'items', 'effects', 'sandbox', 'play'])
    {
      assert.equal(started.layout.ZoneOf(started.layout.FindGroup(pane).id), 'center', pane);
    }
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
