import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import {
  MatchTarget,
  MenuItems,
} from '../tools/score-studio/studio/kit/contextMenuRegistry.js';
import { ContextMenu } from '../tools/score-studio/studio/kit/contextMenu.js';
import { StudioText } from '../tools/score-studio/studioText.js';

const cases = JSON.parse(readFileSync(
  new URL('./fixtures/context-menu-cases.json', import.meta.url),
  'utf8',
));
const { registry } = cases;

function describeItem(item)
{
  if (item.separator)
  {
    return 'separator';
  }
  if (item.heading)
  {
    return 'heading';
  }
  const state = item.enabled === false
    ? 'off'
    : 'on';
  const own = `${item.id}:${state}`;
  return item.items
    ? `${own}>${item.items.map(describeItem).join(',')}`
    : own;
}

for (const entry of cases.factCases)
{
  test(`registry menu rules: ${entry.name}`, () =>
  {
    const items = MenuItems(
      registry,
      'tileMenu',
      entry.facts,
    );
    assert.deepEqual(items.map(describeItem), entry.expect);
  });
}

test('a menu row reads its words from studioText and its args from the registry', () =>
{
  const [first] = MenuItems(
    registry,
    'tileMenu',
    { canFirst: false },
  );
  assert.equal(first.label, StudioText('contextMenu.tile.edit'));
  assert.equal(first.hint, StudioText('contextMenu.tile.deleteOff'));
  assert.deepEqual(first.args, {});
});

test('a target is found by its selector, nearest registry order first', () => withKitDom(dom =>
{
  const { document: doc } = dom;
  const tile = doc.createElement('div');
  tile.className = 'fixture-tile';
  tile.setAttribute('data-fixture-id', 'one');
  const badge = doc.createElement('span');
  badge.className = 'fixture-badge';
  tile.append(badge);
  assert.equal(MatchTarget(registry, badge).target.id, 'badge');
  assert.equal(MatchTarget(registry, tile).target.id, 'tile');
  assert.equal(MatchTarget(registry, doc.createElement('p')), null);
}));

function menuHarness(dom, resolveSpec)
{
  const { document: doc } = dom;
  const docListeners = new Map();
  const view = {
    innerWidth: 800,
    innerHeight: 600,
    addEventListener()
    {},
    removeEventListener()
    {},
  };
  const host = {
    body: doc.body,
    createElement: tag => doc.createElement(tag),
    defaultView: view,
    activeElement: doc.body,
    addEventListener: (type, listener) => docListeners.set(type, listener),
    removeEventListener: type => docListeners.delete(type),
  };
  const calls = [];
  const menu = new ContextMenu({
    doc: host,
    resolve: resolveSpec,
    run: (
      action,
      args,
      context,
    ) => calls.push([
      action,
      args,
      context,
    ]),
  });
  const root = doc.createElement('div');
  doc.body.append(root);
  menu.Attach(root);
  return {
    menu,
    root,
    calls,
    docListeners,
    doc,
  };
}

test('right-click opens menu, choice runs once and closes, Shift keeps native menu', () =>
  withKitDom(dom =>
  {
    const spec = {
      items: [
        {
          label: 'One',
          action: 'one',
          args: { id: 'itemOne' },
        },
        {
          label: 'Group',
          items: [
            {
              label: 'Inner',
              action: 'inner',
            },
          ],
        },
      ],
      context: { which: 'ctx' },
    };
    const harness = menuHarness(dom, () => spec);
    const shifted = new dom.Event('contextmenu', { cancelable: true, shiftKey: true });
    shifted.clientX = 10;
    shifted.clientY = 10;
    harness.root.dispatchEvent(shifted);
    assert.equal(shifted.defaultPrevented, false);
    assert.equal(harness.menu.IsOpen, false);
    const press = new dom.Event('contextmenu', { cancelable: true });
    press.clientX = 10;
    press.clientY = 10;
    harness.root.dispatchEvent(press);
    assert.equal(press.defaultPrevented, true);
    assert.equal(harness.menu.IsOpen, true);
    const entries = harness.doc.body.querySelectorAll('.studio-context-item');
    assert.deepEqual(entries.map(entry => entry.textContent), ['One', 'Group']);
    assert.ok(entries[1].querySelector('.studio-context-caret'));
    assert.equal(entries[1].getAttribute('aria-haspopup'), 'menu');
    entries[0].click();
    assert.deepEqual(harness.calls, [
      [
        'one',
        { id: 'itemOne' },
        { which: 'ctx' },
      ],
    ]);
    assert.equal(harness.menu.IsOpen, false);
  }));

test('Escape closes the menu and is consumed; an outside press closes it and is not', () =>
  withKitDom(dom =>
  {
    const spec = {
      items: [
        {
          label: 'One',
          action: 'one',
        },
      ],
    };
    const harness = menuHarness(dom, () => spec);
    const open = () =>
    {
      const press = new dom.Event('contextmenu', { cancelable: true });
      press.clientX = 5;
      press.clientY = 5;
      harness.root.dispatchEvent(press);
    };
    open();
    const esc = new dom.Event('keydown', { cancelable: true });
    esc.key = 'Escape';
    harness.docListeners.get('keydown')(esc);
    assert.equal(esc.defaultPrevented, true);
    assert.equal(harness.menu.IsOpen, false);
    open();
    const outside = new dom.Event('pointerdown', { cancelable: true });
    harness.docListeners.get('pointerdown')(outside);
    assert.equal(outside.defaultPrevented, false);
    assert.equal(harness.menu.IsOpen, false);
  }));

test('a press that resolves to nothing leaves the browser menu alone', () => withKitDom(dom =>
{
  const harness = menuHarness(dom, () => null);
  const press = new dom.Event('contextmenu', { cancelable: true });
  harness.root.dispatchEvent(press);
  assert.equal(press.defaultPrevented, false);
  assert.equal(harness.menu.IsOpen, false);
}));

const realRegistry = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/contextMenuTargets.json', import.meta.url),
  'utf8',
));
const handlerSource = readFileSync(
  new URL('../tools/score-studio/studio/contextMenuHandlers.js', import.meta.url),
  'utf8',
);
const paneSource = readFileSync(
  new URL('../tools/score-studio/studio/paneActionHandlers.js', import.meta.url),
  'utf8',
);

function actionsIn(rows)
{
  return rows.flatMap(row =>
  {
    const own = row.action
      ? [row.action]
      : [];
    const nested = Array.isArray(row.submenu)
      ? actionsIn(row.submenu)
      : [];
    return [
      ...own,
      ...nested,
    ];
  });
}

test('every action the real registry names has a handler and every menu a target', () =>
{
  const named = new Set(Object.values(realRegistry.menus).flatMap(actionsIn));
  assert.ok(named.size > 0);
  for (const action of named)
  {
    const handlerRule = new RegExp(String.raw`\b${action}:\s`);
    const ownHandler = handlerRule.test(handlerSource);
    const paneRun = realRegistry.paneActions.includes(action)
      && handlerRule.test(paneSource);
    assert.ok(ownHandler || paneRun, `no handler for ${action}`);
  }
  const used = new Set(realRegistry.targets.map(target => target.menu));
  assert.deepEqual([...used].sort(), Object.keys(realRegistry.menus).sort());
});

test('the tile menu lists the owner\'s rows in order', () =>
{
  const facts = {
    canDelete: true,
    canAddToDeck: true,
    inDecks: true,
    decksToAdd: [
      {
        id: 'deckOne',
        label: 'Deck One',
      },
    ],
    decksHolding: [
      {
        id: 'deckOne',
        label: 'Deck One',
      },
    ],
    templates: [],
  };
  const items = MenuItems(
    realRegistry,
    'cardTile',
    facts,
  );
  const labels = items.filter(item => item.label).map(item => item.label);
  assert.deepEqual(labels, [
    'Edit',
    'Duplicate',
    'Delete',
    'Add to deck',
    'Remove from deck',
    'Save as template',
    'Load from template',
    'Test in fight',
    'Copy id',
  ]);
  const add = items.find(item => item.id === 'addToDeck');
  assert.deepEqual(add.items.map(item => item.args), [{ id: 'deckOne' }]);
});

test('the tile hover column holds equal-purpose buttons that reuse the strip actions', () =>
{
  const hover = JSON.parse(readFileSync(
    new URL('../tools/score-studio/studio/cardTileHover.json', import.meta.url),
    'utf8',
  ));
  assert.deepEqual(
    hover.buttons.map(button => button.id),
    [
      'edit',
      'duplicate',
      'delete',
    ],
  );
  for (const button of hover.buttons)
  {
    const known = button.action === 'edit' || realRegistry.paneActions.includes(button.action);
    assert.ok(known, button.id);
    assert.ok(StudioText(button.titleKey, { name: 'Fixture' }), button.id);
  }
});

function pointerEvent(
  dom,
  type,
  extra,
)
{
  const event = new dom.Event(type, { cancelable: true, ...extra });
  event.clientX = extra.clientX ?? 20;
  event.clientY = extra.clientY ?? 20;
  return event;
}

function dispatchTouchEvent(
  dom,
  target,
  type,
  extra = {},
)
{
  target.dispatchEvent(pointerEvent(
    dom,
    type,
    {
      pointerType: 'touch',
      ...extra,
    },
  ));
}

function dispatchClick(dom, target)
{
  const event = new dom.Event('click', {
    cancelable: true,
    bubbles: true,
  });
  target.dispatchEvent(event);
  return event;
}

test('a touch long-press opens the menu; a mouse press, move or early lift does not',
  (context) => withKitDom(dom =>
  {
    context.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const spec = {
      items: [
        {
          label: 'One',
          action: 'one',
        },
      ],
    };
    const harness = menuHarness(dom, () => spec);
    const press = (pointerType, move) =>
    {
      harness.root.dispatchEvent(pointerEvent(
        dom,
        'pointerdown',
        { pointerType },
      ));
      if (move)
      {
        harness.root.dispatchEvent(pointerEvent(
          dom,
          'pointermove',
          {
            pointerType,
            clientX: 80,
          },
        ));
      }
      context.mock.timers.tick(600);
    };

    press('mouse', false);
    assert.equal(harness.menu.IsOpen, false);
    press('touch', true);
    assert.equal(harness.menu.IsOpen, false);

    dispatchTouchEvent(
      dom,
      harness.root,
      'pointerdown',
    );
    context.mock.timers.tick(200);
    dispatchTouchEvent(
      dom,
      harness.root,
      'pointerup',
    );
    context.mock.timers.tick(600);
    assert.equal(harness.menu.IsOpen, false);

    press('touch', false);
    assert.equal(harness.menu.IsOpen, true);
  }));

test('long-press dedupes native contextmenu after pointercancel or pointerup and swallows one click',
  (context) => withKitDom(dom =>
  {
    context.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const spec = {
      items: [
        {
          label: 'One',
          action: 'one',
        },
      ],
    };
    let resolveCount = 0;
    const harness = menuHarness(dom, () =>
    {
      resolveCount += 1;
      return spec;
    });
    dispatchTouchEvent(
      dom,
      harness.root,
      'pointerdown',
    );
    context.mock.timers.tick(600);
    assert.equal(resolveCount, 1);

    // Android fires pointercancel and Windows touch/pen fires pointerup before contextmenu.
    dispatchTouchEvent(
      dom,
      harness.root,
      'pointercancel',
    );
    const nativeMenu = new dom.Event('contextmenu', { cancelable: true });
    harness.root.dispatchEvent(nativeMenu);
    assert.equal(nativeMenu.defaultPrevented, true);
    assert.equal(resolveCount, 1);

    context.mock.timers.tick(1200);
    assert.equal(dispatchClick(dom, harness.root).defaultPrevented, true);
    assert.equal(dispatchClick(dom, harness.root).defaultPrevented, false);
  }));

test('text inputs and textareas keep the native browser context menu', () => withKitDom(dom =>
{
  const { document: doc } = dom;
  const row = doc.createElement('div');
  row.className = 'name-input-row';
  const input = doc.createElement('input');
  input.id = 'edit-name';
  row.append(input);
  assert.equal(MatchTarget(realRegistry, input), null);
  assert.equal(MatchTarget(realRegistry, row).target.id, 'name');
  const label = doc.createElement('label');
  label.setAttribute('for', 'edit-name');
  assert.equal(MatchTarget(realRegistry, label).target.id, 'name');
}));

test('a scroll right after the menu opens (the gallery settling) leaves it open; a later one closes it', (context) =>
  withKitDom(dom =>
  {
    context.mock.timers.enable({ apis: ['Date'] });
    const harness = menuHarness(dom, () => ({
      items: [{ label: 'One', action: 'one' }],
      context: {},
    }));
    const press = new dom.Event('contextmenu', { cancelable: true });
    press.clientX = 10;
    press.clientY = 10;
    harness.root.dispatchEvent(press);
    assert.equal(harness.menu.IsOpen, true);
    harness.docListeners.get('scroll')();
    assert.equal(harness.menu.IsOpen, true, 'a scroll in the same instant does not close it');
    context.mock.timers.tick(1000);
    harness.docListeners.get('scroll')();
    assert.equal(harness.menu.IsOpen, false, 'a later scroll does');
  }));
