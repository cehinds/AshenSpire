// The Git pane's list: the branches the server reports, the current one marked, a press on
// another switches to it, and a server that cannot run git says so instead of offering buttons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { BuildGitList } from '../tools/score-studio/studio/git/gitList.js';
import featureTable from '../tools/score-studio/studio/features/features.json' with { type: 'json' };

const text = (key, tokens) => tokens?.branch ? `${key}:${tokens.branch}` : key;
const view = { branches: ['dev', 'feature/x'], current: 'dev', unavailable: false };

function build(dom, state, calls = [])
{
  return BuildGitList({
    document: dom.document,
    text,
    state,
    onSwitch: (branch) => calls.push(['switch', branch]),
    onFetch: () => calls.push(['fetch']),
  });
}

test('each branch is a row, the current one marked, and a fetch button ends the list', () =>
{
  withKitDom((dom) =>
  {
    const list = build(dom, view);
    const rows = list.querySelectorAll('.git-row');
    assert.deepEqual(rows.map((row) => row.textContent), ['git.branch:dev', 'git.branch:feature/x']);
    assert.ok(rows[0].classList.contains('is-current'));
    assert.equal(rows[1].classList.contains('is-current'), false);
    assert.equal(list.querySelectorAll('.git-fetch').length, 1);
  });
});

test('pressing another branch switches to it; pressing the current one does nothing', () =>
{
  withKitDom((dom) =>
  {
    const calls = [];
    const list = build(dom, view, calls);
    const rows = list.querySelectorAll('.git-row');
    rows[0].click();
    rows[1].click();
    list.querySelector('.git-fetch').click();
    assert.deepEqual(calls, [['switch', 'feature/x'], ['fetch']]);
  });
});

test('a server that cannot run git shows a note and no buttons', () =>
{
  withKitDom((dom) =>
  {
    const list = build(dom, { branches: [], current: '', unavailable: true });
    assert.equal(list.querySelectorAll('.git-row').length, 0);
    assert.equal(list.querySelectorAll('.git-fetch').length, 0);
    assert.equal(list.querySelector('.git-note').textContent, 'git.unavailable');
  });
});

test('the Git pane is a feature naming its factory, off until Settings turns it on', () =>
{
  const entry = featureTable.features.find((feature) => feature.id === 'git');
  assert.equal(entry.enabled, false);
  assert.equal(entry.content.paneFactory, 'git');
});
