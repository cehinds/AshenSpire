// The dock kit's pane and the dock workspace hand the Deploy pane back and forth: where its
// element lives after each switch, and a kit that is out of the page keeps out of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeMedia,
  fakeStudioPage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';

globalThis.location ??= { hostname: 'localhost', search: '' };
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
globalThis.ResizeObserver ??= class
{
  observe() {}
  disconnect() {}
};
const { DockablePane } = await import('../tools/score-studio/studio/kit/dockablePane.js');
const { DeployPlacement } = await import('../tools/score-studio/studio/deployPlacement.js');

const KIT_TEXT = {
  title: 'Deploy',
  headTip: 'head',
  splitterTip: 'splitter',
  gripTip: 'grip',
  menuHead: 'menu',
  closeTip: 'close',
};

function createKit(content)
{
  return new DockablePane({
    id: 'kit-pane',
    text: KIT_TEXT,
    content,
    splitColumn: () => null,
    onModeChange() {},
  });
}

test('the Deploy pane element follows wide, narrow, wide and narrow again', () =>
{
  withKitDom((dom) =>
  {
    const { main } = fakeStudioPage(dom);
    const media = fakeMedia();
    const started = startWorkspace(memoryStorage(), media);
    const element = dom.document.createElement('div');
    let kit = null;
    const placement = new DeployPlacement({ Element: element }, () =>
    {
      kit = createKit(element);
      return kit;
    });
    const dockBody = () => started.panes.get('deploy').Body;
    assert.equal(element.parentNode, dockBody());
    media.setNarrow(true);
    assert.equal(element.parentNode, kit.body, 'narrow: back in the kit body');
    assert.ok(kit.pane.parentNode, 'the kit frame is in the page');
    media.setNarrow(false);
    assert.equal(element.parentNode, dockBody());
    assert.equal(kit.pane.parentNode, null, 'the kit frame is out of the page');
    media.setNarrow(true);
    assert.equal(element.parentNode, kit.body, 'narrow again: back in the kit body');
    assert.equal(main.querySelector('.dockws-root'), null);
    assert.ok(placement);
  });
});

test('a detached kit does not mount itself again on Escape', () =>
{
  withKitDom((dom, win) =>
  {
    fakeStudioPage(dom);
    const element = dom.document.createElement('div');
    const kit = createKit(element);
    kit.Mount();
    kit.SetMode('floating');
    kit.Detach();
    win.press('Escape');
    assert.equal(kit.pane.parentNode, null);
    assert.equal(kit.Mode, 'floating', 'the mode is untouched while detached');
    kit.Mount();
    assert.ok(kit.pane.parentNode || kit.floatShell, 'mounting again brings it back');
    win.press('Escape');
    assert.notEqual(kit.Mode, 'floating', 'and Escape works again once mounted');
  });
});
