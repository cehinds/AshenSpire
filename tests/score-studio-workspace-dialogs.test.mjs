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
    this.parentNode = null;
    this.open = true;
    this.nested = [];
    this.selectors = [];
  }

  matches(selector)
  {
    return this.matching.includes(selector);
  }

  contains(target)
  {
    if (target === this)
    {
      return true;
    }
    return this.childNodes.some((child) => child.contains?.(target));
  }

  append(...nodes)
  {
    nodes.forEach((node) =>
    {
      if (node.parentNode)
      {
        node.remove();
      }
      node.parentNode = this;
      this.childNodes.push(node);
      this.children.push(node);
    });
  }

  replaceChildren(...nodes)
  {
    [...this.childNodes].forEach((child) =>
    {
      child.parentNode = null;
    });
    this.childNodes = [];
    this.children = [];
    this.append(...nodes);
  }

  remove()
  {
    if (!this.parentNode)
    {
      return;
    }
    this.parentNode.childNodes = this.parentNode.childNodes.filter((node) => node !== this);
    this.parentNode.children = this.parentNode.children.filter((node) => node !== this);
    this.parentNode = null;
  }

  querySelectorAll(selector)
  {
    if (this.nested.length > 0)
    {
      return this.nested.filter((element) => element.selectors.includes(selector));
    }
    const found = [];
    const visit = (node) =>
    {
      node.childNodes.forEach((child) =>
      {
        const byClass = selector.split(',').some((part) =>
        {
          const trimmed = part.trim();
          return trimmed.startsWith('.') && child.classList.has(trimmed.slice(1));
        });
        if (child.selectors.includes(selector) || byClass)
        {
          found.push(child);
        }
        visit(child);
      });
    };
    visit(this);
    return found;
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
  const controlsCss = read('studio/workspace/css/10-frame-controls.css');
  assert.ok(css.includes(`.${config.backdropClasses[0]} `));
  assert.ok(css.includes(`.${config.boxClasses[0]} `));
  assert.equal(kit.modal.classes.backdrop, config.backdropClasses[0]);
  assert.ok(config.mappedClasses.list.some((mapping) => mapping.add.includes('primary')));
  assert.ok(controlsCss.includes('.ctl:disabled'));
  assert.ok(controlsCss.includes('button.ctl.primary:hover:not(:disabled)'));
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

function withFakeDom(run)
{
  const observers = [];
  const previousDocument = globalThis.document;
  const previousObserver = globalThis.MutationObserver;
  globalThis.document = {
    createElement: () => new FakeElement(),
  };
  globalThis.MutationObserver = class FakeMutationObserver
  {
    constructor(callback)
    {
      this.callback = callback;
      this.active = false;
      observers.push(this);
    }

    observe()
    {
      this.active = true;
    }

    disconnect()
    {
      this.active = false;
    }

    takeRecords()
    {
      return [];
    }

    trigger()
    {
      if (this.active)
      {
        this.callback([]);
      }
    }
  };
  try
  {
    run(() => observers.forEach((observer) => observer.trigger()));
  }
  finally
  {
    globalThis.document = previousDocument;
    globalThis.MutationObserver = previousObserver;
  }
}

test('replacing children of a wrapped dialog replaces the panel contents without stacking', () =>
{
  withFakeDom((flushObservers) =>
  {
    const dialog = new FakeElement(['studio-modal', 'desktop-update'], [':modal']);
    const checkingHeading = new FakeElement();
    const checkingLines = new FakeElement(['desktop-update-lines']);
    const checkingActions = new FakeElement(['modal-actions']);
    const cancel = new FakeElement(['s-btn']);
    checkingActions.append(cancel);
    dialog.append(checkingHeading, checkingLines, checkingActions);

    assert.equal(FrameDialog(dialog), true);
    assert.equal(dialog.children.length, 1);
    const panel = dialog.firstElementChild;
    assert.deepEqual(panel.children, [checkingHeading, checkingLines, checkingActions]);
    assert.ok(cancel.classList.has('ctl') && !cancel.classList.has('s-btn'));

    const progressHeading = new FakeElement();
    const progressBar = new FakeElement(['desktop-update-bar']);
    const progressStages = new FakeElement(['desktop-update-stages']);
    dialog.replaceChildren(progressHeading, progressBar, progressStages);
    flushObservers();

    assert.deepEqual(dialog.children, [panel]);
    assert.deepEqual(panel.children, [progressHeading, progressBar, progressStages]);

    const readyHeading = new FakeElement();
    const readyActions = new FakeElement(['modal-actions']);
    const later = new FakeElement(['s-btn']);
    const restart = new FakeElement(['s-btn', 's-btn-primary']);
    readyActions.append(later, restart);
    dialog.replaceChildren(readyHeading, readyActions);
    flushObservers();

    assert.deepEqual(dialog.children, [panel]);
    assert.deepEqual(panel.children, [readyHeading, readyActions]);
    assert.ok(readyActions.classList.has('modal-buttons'));
    assert.ok(later.classList.has('ctl') && !later.classList.has('s-btn'));
    assert.ok(restart.classList.has('primary') && !restart.classList.has('s-btn-primary'));
    assert.equal(restart.style.boxShadow, 'none');

    assert.equal(UnframeDialog(dialog), true);
    assert.deepEqual(dialog.children, [readyHeading, readyActions]);
    assert.deepEqual([...restart.classList].sort(), ['s-btn', 's-btn-primary']);
    assert.equal(restart.style.boxShadow, undefined);
  });
});

test('appending to a wrapped dialog keeps earlier panel children and maps new controls', () =>
{
  withFakeDom((flushObservers) =>
  {
    const dialog = new FakeElement(['studio-modal'], [':modal']);
    const heading = new FakeElement();
    const body = new FakeElement();
    dialog.append(heading, body);

    assert.equal(FrameDialog(dialog), true);
    const panel = dialog.firstElementChild;
    const footer = new FakeElement(['modal-actions']);
    const confirm = new FakeElement(['s-btn', 's-btn-primary']);
    footer.append(confirm);
    dialog.append(footer);
    flushObservers();

    assert.deepEqual(dialog.children, [panel]);
    assert.deepEqual(panel.children, [heading, body, footer]);
    assert.ok(footer.classList.has('modal-buttons'));
    assert.ok(confirm.classList.has('ctl') && confirm.classList.has('primary'));
    assert.equal(UnframeDialog(dialog), true);
    assert.deepEqual(dialog.children, [heading, body, footer]);
  });
});
