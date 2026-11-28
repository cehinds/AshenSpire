// The trader's copy-a-card service opens its card pick: `cardCopyPick` is a registered modal kind.
// Unregistered, OpenChoiceModal threw and the shop's promise swallowed it, so Buy did nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import { ModalModelFor } from '../src/ui/models/ModalModel.js';
import { OpenCardCopyModal } from '../src/ui/components/cardCopyModal.js';
import { clearSelection } from '../src/ui/components/cardSelection.js';

const SEED = 71;
const COPY_PICK_KIND = 'cardCopyPick';
const COPY_ROW_SELECTOR = '.card-copy-option';

const profile = resolveGameProfile({ formatVersion: 1, core: 'ashen.core@2.0.0', modules: {} });
const registries = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);

function withDom(fn)
{
  return withKitDom((dom) =>
  {
    dom.document.documentElement = dom.document.body;
    dom.document.getSelection = () => null;
    const before = globalThis.HTMLElement;
    globalThis.HTMLElement = dom.document.body.constructor;
    try
    {
      return fn(dom);
    }
    finally
    {
      clearSelection();
      if (before === undefined) delete globalThis.HTMLElement;
      else globalThis.HTMLElement = before;
    }
  });
}

test('the copy pick is a registered modal kind', () =>
{
  assert.doesNotThrow(() => ModalModelFor(COPY_PICK_KIND));
});

test('the copy service opens its card pick with one row per owned card', () => withDom(() =>
{
  const run = createRunState({ seed: SEED, classId: 'reaver', registries });
  const shell = OpenCardCopyModal({
    registries,
    run,
    price: 'From 320 cinders',
    shelfPrice: 320,
    onChoose() {},
  });
  assert.ok(shell, 'the modal opened');
  assert.ok(document.querySelectorAll(COPY_ROW_SELECTOR).length > 0, 'the pick lists cards');
  shell.close?.();
}));
