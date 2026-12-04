// The topbar markup: the parked dock header keeps its menu ids and Run mounts, the workspace
// topbar shows the project name, and the draft pill keeps its id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import topbarConfig from '../tools/score-studio/studio/deployTopbar.json' with { type: 'json' };

const ROOT = 'tools/score-studio/';
const html = readFileSync(`${ROOT}index.html`, 'utf8');
const DOCK_HEADER_START = '<header class="studio-topbar">';
const DOCK_HEADER_END = '</header>';
const topbar = html.slice(html.indexOf(DOCK_HEADER_START), html.indexOf(DOCK_HEADER_END));
const WORKSPACE_TOPBAR_START = '<div class="topbar"';
const WORKSPACE_TOPBAR_END = '<div class="b-row"';
const workspaceTopbar = html.slice(
  html.indexOf(WORKSPACE_TOPBAR_START),
  html.indexOf(WORKSPACE_TOPBAR_END),
);

test('the topbar has the Run mount and the right group the deploy controls fill', () =>
{
  assert.ok(topbar.includes(`id="${topbarConfig.mountId}"`));
  assert.ok(topbar.includes(`id="${topbarConfig.rightMountId}"`));
  assert.ok(
    topbar.indexOf(topbarConfig.mountId) < topbar.indexOf(topbarConfig.rightMountId),
    'Run sits before the right group',
  );
});

test('the workspace topbar shows the project name and the page keeps the draft pill id', () =>
{
  assert.ok(workspaceTopbar.includes('id="studio-project-name"'));
  assert.ok(html.includes('id="draft-status"'));
});

test('the menu names keep their ids', () =>
{
  for (const id of ['file', 'edit', 'view', 'deck', 'cards', 'tools', 'window', 'help'])
  {
    assert.ok(topbar.includes(`id="menu-${id}"`), id);
  }
});
