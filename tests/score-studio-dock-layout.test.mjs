// The Score Studio dock workspace: config inheritance and the layout model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ResolveExtends,
  ResolvePane,
} from '../tools/score-studio/studio/dock/dockConfig.js';

const BASE_ENTRIES = {
  base: {
    $note: 'dropped',
    size: 1,
    list: ['a', 'b'],
    nested: { keep: true, change: 'base' },
  },
  child: {
    extends: 'base',
    list: ['c'],
    nested: { change: 'child' },
  },
  grandchild: {
    extends: 'child',
    size: 3,
  },
};

test('ResolveExtends merges the chain base first and drops extends and $note', () =>
{
  assert.deepEqual(ResolveExtends(BASE_ENTRIES, 'grandchild'), {
    size: 3,
    list: ['c'],
    nested: { keep: true, change: 'child' },
  });
  assert.deepEqual(ResolveExtends(BASE_ENTRIES, 'base').list, ['a', 'b']);
});

test('ResolveExtends returns copies, never the config objects', () =>
{
  const resolved = ResolveExtends(BASE_ENTRIES, 'child');
  resolved.nested.keep = false;
  resolved.list.push('z');
  assert.equal(BASE_ENTRIES.base.nested.keep, true);
  assert.deepEqual(BASE_ENTRIES.child.list, ['c']);
});

test('ResolveExtends throws on an unknown base and on a cycle', () =>
{
  assert.throws(() => ResolveExtends({ a: { extends: 'missing' } }, 'a'), /unknown entry "missing"/);
  assert.throws(() => ResolveExtends(BASE_ENTRIES, 'nope'), /unknown entry "nope"/);
  const cycle = {
    first: { extends: 'second' },
    second: { extends: 'first' },
  };
  assert.throws(() => ResolveExtends(cycle, 'first'), /cycle/);
  assert.throws(() => ResolveExtends({ self: { extends: 'self' } }, 'self'), /cycle/);
});

test('ResolvePane merges the family chain, then the pane, and adds the id', () =>
{
  const registry = {
    families: {
      pane: { foldable: true, closable: true },
      tool: { extends: 'pane', home: 'right' },
      inspector: { extends: 'tool', closable: false },
    },
    panes: {
      look: { family: 'inspector', titleKey: 'look.title', home: 'left' },
      plain: { family: 'pane' },
    },
  };
  assert.deepEqual(ResolvePane(registry, 'look'), {
    foldable: true,
    closable: false,
    home: 'left',
    family: 'inspector',
    titleKey: 'look.title',
    id: 'look',
  });
  assert.equal(ResolvePane(registry, 'plain').id, 'plain');
  assert.throws(() => ResolvePane(registry, 'ghost'), /unknown pane "ghost"/);
});
