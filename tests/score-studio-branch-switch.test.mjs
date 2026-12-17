// Switching git branches never happens on one click: a modal asks first (and, with unsaved edits,
// offers Save first), and after a switch Studio reloads so a later Save cannot write old content.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { SwitchBranch } from '../tools/score-studio/studio/git/branchSwitch.js';
import { AskChoice } from '../tools/score-studio/studio/git/choiceModal.js';
import { SaveKeptEdits } from '../tools/score-studio/studio/git/saveKeptEdits.js';
import { StudioSaveResult } from '../tools/score-studio/studioSave.js';

function deps(overrides = {})
{
  const log = [];
  const base = {
    isDirty: () => false,
    ask: async (request) =>
    {
      log.push(['ask', request.choices.map((choice) => choice.value), request.noteKey]);
      return 'switch';
    },
    save: async () =>
    {
      log.push(['save']);
      return true;
    },
    switchRequest: async (branch) =>
    {
      log.push(['switch', branch]);
      return { ok: true };
    },
    discardDraft: () => log.push(['discard']),
    reload: () => log.push(['reload']),
    notifyError: (message) => log.push(['error', message]),
    text: (key) => key,
  };
  return { log, deps: { ...base, ...overrides } };
}

test('a clean draft asks Switch or Cancel, then switches and reloads', async () =>
{
  const { log, deps: made } = deps();
  const result = await SwitchBranch({ branch: 'dev', current: 'main', deps: made });
  assert.equal(result.status, 'switched');
  assert.deepEqual(log, [
    ['ask', ['switch', 'cancel'], 'git.confirm.note'],
    ['switch', 'dev'],
    ['reload'],
  ]);
});

test('cancelling does nothing: no switch, no reload', async () =>
{
  const { log, deps: made } = deps({ ask: async () => 'cancel' });
  const result = await SwitchBranch({ branch: 'dev', current: 'main', deps: made });
  assert.equal(result.status, 'cancelled');
  assert.deepEqual(log, []);
});

test('the branch already current is not asked about', async () =>
{
  const { log, deps: made } = deps();
  const result = await SwitchBranch({ branch: 'main', current: 'main', deps: made });
  assert.equal(result.status, 'same');
  assert.deepEqual(log, []);
});

test('unsaved edits say so and offer Save first, Switch anyway, Cancel', async () =>
{
  const { log, deps: made } = deps({ isDirty: () => true });
  await SwitchBranch({ branch: 'dev', current: 'main', deps: made });
  assert.deepEqual(log[0], ['ask', ['save', 'switch', 'cancel'], 'git.confirm.dirtyNote']);
});

test('Save first saves, then switches, and the draft is not discarded', async () =>
{
  const { log, deps: made } = deps({ isDirty: () => true, ask: async () => 'save' });
  const result = await SwitchBranch({ branch: 'dev', current: 'main', deps: made });
  assert.equal(result.status, 'switched');
  assert.deepEqual(log, [['save'], ['switch', 'dev'], ['reload']]);
});

test('a save that fails stops the switch', async () =>
{
  const { log, deps: made } = deps({
    isDirty: () => true,
    ask: async () => 'save',
    save: async () => false,
  });
  const result = await SwitchBranch({ branch: 'dev', current: 'main', deps: made });
  assert.equal(result.status, 'saveFailed');
  assert.equal(log.some((entry) => entry[0] === 'switch'), false);
  assert.equal(log.some((entry) => entry[0] === 'error'), true);
});

test('Switch anyway drops the draft after the switch, so it cannot be written over the branch', async () =>
{
  const { log, deps: made } = deps({ isDirty: () => true, ask: async () => 'switch' });
  await SwitchBranch({ branch: 'dev', current: 'main', deps: made });
  assert.deepEqual(log, [['switch', 'dev'], ['discard'], ['reload']]);
});

test('a switch the server refuses shows the error and reloads nothing', async () =>
{
  const { log, deps: made } = deps({ switchRequest: async () => ({ ok: false, error: 'dirty tree' }) });
  const result = await SwitchBranch({ branch: 'dev', current: 'main', deps: made });
  assert.equal(result.status, 'failed');
  assert.equal(log.some((entry) => entry[0] === 'reload'), false);
  assert.equal(log.some((entry) => entry[0] === 'discard'), false);
  assert.equal(log.some((entry) => entry[0] === 'error'), true);
});

test('the choice modal resolves the pressed button, and Escape means cancel', async () =>
{
  await withKitDom(async (dom) =>
  {
    const shown = [];
    const original = dom.document.createElement;
    dom.document.createElement = (tag) =>
    {
      const element = original(tag);
      if (tag === 'dialog')
      {
        element.showModal = () => shown.push(element);
      }
      return element;
    };
    const request = { heading: 'h', note: 'n', choices: [
      { value: 'save', text: 'Save first', primary: true },
      { value: 'cancel', text: 'Cancel' },
    ] };
    const first = AskChoice(dom.document, request);
    shown[0].returnValue = 'save';
    shown[0].dispatchEvent({ type: 'close' });
    assert.equal(await first, 'save');
    const second = AskChoice(dom.document, request);
    shown[1].returnValue = '';
    shown[1].dispatchEvent({ type: 'close' });
    assert.equal(await second, 'cancel');
  });
});

test('Save first lets the switch go on only when the edits reached disk', () =>
{
  assert.equal(SaveKeptEdits(StudioSaveResult.Saved), true);
  assert.equal(SaveKeptEdits(StudioSaveResult.Unchanged), true);
  assert.equal(SaveKeptEdits(StudioSaveResult.Stale), false);
  assert.equal(SaveKeptEdits(StudioSaveResult.Failed), false);
  assert.equal(SaveKeptEdits(StudioSaveResult.Downloaded), false);
});
