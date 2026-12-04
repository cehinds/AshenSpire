// The dock topbar's markup: menus, then the Run mount, then one right group that holds the project
// name and the draft pill; the deploy controls mount into those two places, and the theme styles
// that draw them are linked after the tokens and apply only in the dock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import topbarConfig from '../tools/score-studio/studio/deployTopbar.json' with { type: 'json' };

const ROOT = 'tools/score-studio/';
const html = readFileSync(`${ROOT}index.html`, 'utf8');
const topbar = html.slice(html.indexOf('<header class="studio-topbar">'), html.indexOf('</header>'));
const rightGroup = topbar.slice(topbar.indexOf(`id="${topbarConfig.rightMountId}"`));

test('the topbar has the Run mount and the right group the deploy controls fill', () =>
{
  assert.ok(topbar.includes(`id="${topbarConfig.mountId}"`));
  assert.ok(topbar.includes(`id="${topbarConfig.rightMountId}"`));
  assert.ok(
    topbar.indexOf(topbarConfig.mountId) < topbar.indexOf(topbarConfig.rightMountId),
    'Run sits before the right group',
  );
});

test('the right group holds the project name and the draft pill, ids unchanged', () =>
{
  assert.ok(rightGroup.includes('id="studio-project-name"'));
  assert.ok(rightGroup.includes('id="draft-status"'));
});

test('the menu names keep their ids', () =>
{
  for (const id of ['file', 'edit', 'view', 'deck', 'cards', 'tools', 'window', 'help'])
  {
    assert.ok(topbar.includes(`id="menu-${id}"`), id);
  }
});

test('the theme styles are linked after the tokens', () =>
{
  const at = (name) => html.indexOf(`studio/theme/${name}.css`);
  assert.ok(at('tokens') > 0);
  for (const name of ['chrome', 'menus', 'status'])
  {
    assert.ok(at(name) > at('tokens'), name);
  }
});

test('the topbar and menu styles apply only in the dock', () =>
{
  for (const name of ['chrome', 'menus'])
  {
    const css = readFileSync(`${ROOT}studio/theme/${name}.css`, 'utf8');
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}');
    for (const rule of rules)
    {
      const selectors = rule.split('{')[0].trim();
      const isClassicRule = selectors.startsWith('.studio-publish-btn')
        || selectors.startsWith('.studio-topbar-right');
      if (!selectors || selectors.startsWith(':root') || isClassicRule)
      {
        continue;
      }
      for (const selector of selectors.split(','))
      {
        assert.ok(selector.trim().startsWith('body.dock-workspace-on'), `${name}: ${selector}`);
      }
    }
  }
});
