// The dock draws the mockup's markup (zone, tab-group-node, doc-tab, node-head, edge-tab,
// float-win) beside its own hook classes, so the studio/theme/dock*.css files, the mockup's rules, apply.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withKitDom } from './helpers/dom.mjs';
import { fakeStudioPage, emptyStorage, startWorkspace } from './helpers/dock-workspace-fixture.mjs';

const filePath = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const DOCK_CSS_PARTS = ['dockFrame', 'dockTabs', 'dockEdges', 'dockFloats'];
// The dock's look is four theme files; the rules are read as one.
const THEME = DOCK_CSS_PARTS
  .map((name) => readFileSync(filePath(`../tools/score-studio/studio/theme/${name}.css`), 'utf8'))
  .join(String.fromCharCode(10));

function build(dom)
{
  fakeStudioPage(dom);
  return startWorkspace(emptyStorage());
}

test('zones, tab groups, tabs and panes carry the mockup classes', () =>
{
  withKitDom((dom) =>
  {
    const started = build(dom);
    const root = started.renderer.Root;
    assert.ok(root.querySelector('.dockws-zone.zone'), 'zone');
    assert.ok(root.querySelector('.dockws-group.tab-group-node.node'), 'tab group');
    assert.ok(root.querySelector('.dockws-tabs.doc-tabs'), 'tab strip');
    assert.ok(root.querySelector('.dockws-tab.doc-tab'), 'tab');
    assert.ok(root.querySelector('.dockws-pane.node'), 'pane');
    assert.ok(root.querySelector('.dockws-pane-head.node-head'), 'pane head');
    assert.ok(root.querySelector('.dockws-pane-title.node-title'), 'pane title');
    assert.ok(root.querySelector('.dockws-pane-body.node-body'), 'pane body');
    started.Teardown();
  });
});

test('the Properties over Deploy stack is a split-node, on every redraw', () =>
{
  withKitDom((dom) =>
  {
    const started = build(dom);
    const stack = () => started.renderer.Root.querySelector('.dockws-zone-right .dockws-split-column');
    assert.ok(stack().classList.contains('split-node'));
    started.renderer.Render();
    assert.ok(stack().classList.contains('split-node'));
    started.Teardown();
  });
});

test('an auto-hidden zone draws its edge strip as tab-strip and edge-tab', () =>
{
  withKitDom((dom) =>
  {
    const started = build(dom);
    started.layout.SetAutoHide('right', true);
    started.renderer.Render();
    const root = started.renderer.Root;
    assert.ok(root.querySelector('.dockws-edge.tab-strip'), 'edge strip');
    assert.ok(root.querySelector('.dockws-edge-tab.edge-tab'), 'edge tab');
    started.Teardown();
  });
});

test('a floating window is a float-win', () =>
{
  withKitDom((dom) =>
  {
    const started = build(dom);
    started.actions.MovePane('items', { kind: 'float', rect: { left: 30, top: 30 } });
    assert.ok(started.renderer.Root.querySelector('.dockws-float.float-win'));
    started.Teardown();
  });
});

test('the dock look is the theme file, in the mockup variables only; the old file is gone', () =>
{
  assert.equal(existsSync(filePath('../tools/score-studio/studio/dock/dockWorkspace.css')), false);
  const css = THEME;
  assert.equal(/--st-/.test(css), false, 'no Studio-only variables');
  assert.match(css, /\.doc-tab\.is-active/);
  assert.match(css, /\.edge-tab/);
  assert.match(css, /\.float-win/);
  const html = readFileSync(filePath('../tools/score-studio/index.html'), 'utf8');
  for (const name of DOCK_CSS_PARTS)
  {
    assert.ok(html.includes(`studio/theme/${name}.css`), name);
  }
  assert.equal(html.includes('theme/dock.css'), false);
  assert.equal(html.includes('dock/dockWorkspace.css'), false);
});

test('centre document tabs are flat underline tabs: panel colour and an accent underline when active', () =>
{
  const css = THEME;
  const rule = css.match(/\.dockws-zone-center \.doc-tab\.is-active\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /background:\s*var\(--panel\)/);
  assert.match(rule, /border-bottom-color:\s*var\(--accent\)/);
  const base = css.match(/\.dockws-zone-center \.doc-tab\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(base, /border:\s*0/);
  assert.match(base, /border-radius:\s*0/);
});

test('the right zone starts at the mockup width, responsive; a dragged size is kept in pixels', () =>
{
  withKitDom((dom) =>
  {
    const started = build(dom);
    const right = () => started.renderer.Root.querySelector('.dockws-zone-right');
    assert.equal(right().style.width, 'clamp(300px, 31vw, 420px)');
    started.layout.SetZoneSize('right', 520);
    started.renderer.Render();
    assert.equal(right().style.width, '520px');
    started.Teardown();
  });
});

test('drop guides are the mockup dock-guide: dark chip, accent border, accent fill when hovered', () =>
{
  const css = THEME;
  const guide = css.match(/\.dockws-guide\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(guide, /background:\s*#20242f/);
  assert.match(guide, /border:\s*1px solid var\(--accent\)/);
  assert.match(guide, /border-radius:\s*6px/);
  const hover = css.match(/\.dockws-guide\.is-hover\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(hover, /background:\s*var\(--accent\)/);
});

test('context menus in the dock are the mockup menu: 28px rows, raised hover, small uppercase heads', () =>
{
  const css = readFileSync(filePath('../tools/score-studio/studio/theme/menus.css'), 'utf8');
  const menu = css.match(/body\.dock-workspace-on \.studio-context-menu \{([^}]*)\}/)?.[1] ?? '';
  assert.match(menu, /min-width:\s*210px/);
  assert.match(menu, /border-radius:\s*8px/);
  const row = css.match(/\.studio-context-menu \.studio-context-item \{([^}]*)\}/)?.[1] ?? '';
  assert.match(row, /height:\s*28px/);
  assert.match(row, /font-size:\s*12\.5px/);
  assert.match(css, /\.studio-context-heading \{[^}]*font-size:\s*10\.5px/);
});

test('a floating window with one pane shows no doc tab under its title', () =>
{
  const css = THEME;
  assert.match(css, /\.float-win \.doc-tabs:has\(> \.doc-tab:only-child\)\s*\{\s*display:\s*none/);
});

test('an open flyout shows no doc-tab strip of its own: the edge tabs already switch panes', () =>
{
  const css = THEME;
  assert.match(css, /\.zone\.is-autohide\.is-flyout \.doc-tabs\s*\{\s*display:\s*none/);
});

test('pressing another edge tab while the flyout is open switches the flyout to that pane', () =>
{
  withKitDom((dom) =>
  {
    const started = build(dom);
    started.actions.EdgeClick('bottom', 'effects');
    assert.deepEqual([started.flyout.Zone, started.flyout.PaneId], ['bottom', 'effects']);
    started.actions.EdgeClick('bottom', 'sandbox');
    assert.deepEqual([started.flyout.Zone, started.flyout.PaneId], ['bottom', 'sandbox']);
    assert.equal(started.layout.FindGroup('sandbox').active, 'sandbox');
    started.Teardown();
  });
});
