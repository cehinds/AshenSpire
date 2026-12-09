import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { ClearToasts, Toast } from '../tools/score-studio/studio/toast.js';
import { DomAttr, DomEvent } from '../tools/score-studio/studio/kit/dom.js';

const config = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/toast.json', import.meta.url),
  'utf8',
));
const studioSettings = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/config/studioSettings.json', import.meta.url),
  'utf8',
));
const DEFAULT_DURATION_MS = studioSettings.timing.toastVisibleMs;
const MOCKED_APIS = ['setTimeout', 'Date'];
const BUTTON_TAG = 'button';
const ACTION_INDEX = 0;
const CLOSE_INDEX = 1;
const ACTION_LABEL = 'Undo';
const HALF_DURATION = Math.floor(DEFAULT_DURATION_MS / 2);

function withToastDom(body)
{
  mock.timers.enable({ apis: MOCKED_APIS });
  try
  {
    withKitDom((dom) =>
    {
      try
      {
        body(dom);
      }
      finally
      {
        ClearToasts();
      }
    });
  }
  finally
  {
    mock.timers.reset();
  }
}

function container()
{
  return document.getElementById(config.elementId);
}

function items()
{
  return container().children;
}

function buttonsOf(item)
{
  return item.querySelectorAll(BUTTON_TAG);
}

function fire(dom, node, type)
{
  node.dispatchEvent(new dom.Event(type));
}

test('a plain toast shows its text, then hides itself', () =>
{
  withToastDom(() =>
  {
    Toast('Saved');
    assert.equal(items().length, 1);
    assert.equal(items()[0].querySelector(`.${config.classes.message}`).textContent, 'Saved');
    assert.equal(container().classList.contains(config.hiddenClass), false);
    mock.timers.tick(DEFAULT_DURATION_MS);
    assert.equal(items().length, 0);
    assert.equal(container().classList.contains(config.hiddenClass), true);
  });
});

test('the stack is a polite status region and an error toast is an alert', () =>
{
  withToastDom(() =>
  {
    Toast('Fine');
    Toast('Broke', { tone: 'error' });
    assert.equal(container().getAttribute(DomAttr.role), config.containerRole);
    assert.equal(container().getAttribute(DomAttr.ariaLive), config.liveRegion);
    const [errorItem, infoItem] = items();
    assert.equal(errorItem.getAttribute(DomAttr.role), config.tones.error.role);
    assert.equal(infoItem.getAttribute(DomAttr.role), null);
    assert.ok(errorItem.classList.contains(config.tones.error.class));
  });
});

test('an action toast calls onAction and then closes', () =>
{
  withToastDom(() =>
  {
    const calls = [];
    Toast('Deleted', {
      tone: 'warning',
      actionLabel: ACTION_LABEL,
      onAction: () => calls.push(items().length),
    });
    const action = buttonsOf(items()[0])[ACTION_INDEX];
    assert.equal(action.textContent, ACTION_LABEL);
    action.click();
    assert.deepEqual(calls, [1]);
    assert.equal(items().length, 0);
  });
});

test('the close button dismisses a toast', () =>
{
  withToastDom(() =>
  {
    Toast('Heads up', { actionLabel: ACTION_LABEL });
    buttonsOf(items()[0])[CLOSE_INDEX].click();
    assert.equal(items().length, 0);
  });
});

test('hovering a toast pauses its timer and leaving resumes it', () =>
{
  withToastDom((dom) =>
  {
    Toast('Hold on');
    const item = items()[0];
    mock.timers.tick(HALF_DURATION);
    fire(dom, item, DomEvent.PointerEnter);
    mock.timers.tick(DEFAULT_DURATION_MS * 3);
    assert.equal(items().length, 1);
    fire(dom, item, DomEvent.PointerLeave);
    mock.timers.tick(DEFAULT_DURATION_MS - HALF_DURATION);
    assert.equal(items().length, 0);
  });
});

test('focus inside a toast also pauses its timer', () =>
{
  withToastDom((dom) =>
  {
    Toast('Focus me');
    const item = items()[0];
    fire(dom, item, DomEvent.FocusIn);
    mock.timers.tick(DEFAULT_DURATION_MS * 2);
    assert.equal(items().length, 1);
    fire(dom, item, DomEvent.FocusOut);
    mock.timers.tick(DEFAULT_DURATION_MS);
    assert.equal(items().length, 0);
  });
});

test('a custom duration sets the time and zero keeps the toast until closed', () =>
{
  withToastDom(() =>
  {
    Toast('Quick', { durationMs: HALF_DURATION });
    Toast('Sticky', { durationMs: 0 });
    mock.timers.tick(HALF_DURATION);
    assert.equal(items().length, 1);
    mock.timers.tick(DEFAULT_DURATION_MS * 10);
    assert.equal(items().length, 1);
  });
});

test('maxVisible caps the stack and the newest toast is on top', () =>
{
  withToastDom(() =>
  {
    const total = config.maxVisible + 2;
    for (let count = 1; count <= total; count += 1)
    {
      Toast(`Toast ${count}`);
    }
    assert.equal(items().length, config.maxVisible);
    const texts = items().map(item => item.querySelector(`.${config.classes.message}`).textContent);
    assert.equal(texts[0], `Toast ${total}`);
    assert.equal(texts.at(-1), `Toast ${total - config.maxVisible + 1}`);
  });
});

test('the stack sits at its configured corner and spacing', () =>
{
  withToastDom(() =>
  {
    Toast('Placed');
    const sides = config.anchors[config.anchor];
    for (const [side, setting] of Object.entries(sides))
    {
      assert.equal(container().style[side], `${config[setting]}${config.pixelUnit}`);
    }
    assert.equal(container().style.gap, `${config.gapPx}${config.pixelUnit}`);
  });
});
