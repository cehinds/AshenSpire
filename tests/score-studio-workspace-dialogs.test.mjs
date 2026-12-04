// The workspace's dialog frame (docs/design/studio-mockup-port.md, task 4.3): the config names
// the mockup's modal classes, and a framed dialog goes back to how Studio drew it on close.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STUDIO_URL = '../tools/score-studio/';
const read = (path) => readFileSync(
  fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
  'utf8',
);
const readJson = (path) => JSON.parse(read(path));
const config = readJson('studio/workspace/config/dialogs.json');
const kit = readJson('studio/workspace/config/kit.json');
const { FrameDialog, UnframeDialog } = await import(
  `${STUDIO_URL}studio/workspace/dialogs/dialogFrame.js`
);

class FakeElement
{
  constructor(classNames = [], matching = [])
  {
    this.classList = new Set(classNames);
    this.classList.add = (...names) => names.forEach((name) => Set.prototype.add.call(this.classList, name));
    this.classList.remove = (...names) => names.forEach((name) => this.classList.delete(name));
    this.classList.contains = (name) => this.classList.has(name);
    this.style = {};
    this.matching = matching;
    this.children = [];
    this.childNodes = [];
    this.open = true;
    this.nested = [];
  }

  matches(selector)
  {
    return this.matching.includes(selector);
  }

  querySelectorAll(selector)
  {
    return this.nested.filter((element) => element.selectors.includes(selector));
  }

  get firstElementChild()
  {
    return this.children[0] ?? null;
  }
}

function fakeDialog()
{
  const form = new FakeElement(['studio-form']);
  const dialog = new FakeElement(['studio-modal'], [':modal']);
  dialog.children = [form];
  dialog.childNodes = [form];
  const cancel = new FakeElement(['s-btn']);
  const save = new FakeElement(['s-btn', 's-btn-primary']);
  cancel.selectors = ['.s-btn'];
  save.selectors = ['.s-btn', '.s-btn-primary'];
  dialog.nested = [cancel, save];
  return { dialog, form, cancel, save };
}

test('the config uses classes the ported mockup CSS defines', () =>
{
  const css = read('studio/workspace/css/72-overlays-tiles.css');
  assert.ok(css.includes(`.${config.backdropClasses[0]} `));
  assert.ok(css.includes(`.${config.boxClasses[0]} `));
  assert.equal(kit.modal.classes.backdrop, config.backdropClasses[0]);
  assert.ok(config.mappedClasses.list.some((mapping) => mapping.add.includes('primary')));
});

test('a modal dialog is framed, and closing puts its classes and style back', () =>
{
  const { dialog, form, cancel, save } = fakeDialog();
  assert.equal(FrameDialog(dialog), true);
  assert.ok(dialog.classList.has('modal-backdrop'));
  assert.ok(form.classList.has('modal'));
  assert.equal(dialog.style.position, 'fixed');
  assert.ok(cancel.classList.has('ctl') && !cancel.classList.has('s-btn'));
  assert.ok(save.classList.has('primary') && !save.classList.has('s-btn-primary'));
  assert.equal(save.style.boxShadow, 'none');
  assert.equal(UnframeDialog(dialog), true);
  assert.deepEqual([...dialog.classList], ['studio-modal']);
  assert.deepEqual([...form.classList], ['studio-form']);
  assert.deepEqual([...save.classList].sort(), ['s-btn', 's-btn-primary']);
  assert.equal(dialog.style.position, undefined);
  assert.equal(save.style.boxShadow, undefined);
});

test('a dialog that is not modal or is skipped stays as it is', () =>
{
  const { dialog } = fakeDialog();
  dialog.matching = [];
  assert.equal(FrameDialog(dialog), false);
  const skipped = fakeDialog().dialog;
  skipped.matching = [':modal', config.skipSelector];
  assert.equal(FrameDialog(skipped), false);
  assert.equal(UnframeDialog(skipped), false);
});

test('dialogKit installs the frame and the old page is untouched', () =>
{
  assert.ok(read('dialogKit.js').includes('InstallDialogFrame()'));
  assert.ok(!read('index.html').includes('modal-backdrop'));
});
