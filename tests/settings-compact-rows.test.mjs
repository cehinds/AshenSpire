import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MarkStatusEvent,
  STATUS_EVENT_ATTRIBUTE,
  StatusEventAttribute,
  SyncSettingsRowHints,
} from '../src/ui/settingsRowHint.js';
import { UiFullText } from '../src/model/strings.js';
import { settingsRowHtml } from '../src/ui/screens/settings.js';
import { SETTINGS_ROWS } from '../src/ui/models/SettingsRowsModel.js';

const STATUS_ATTRIBUTES = [
  'data-fullscreen-status',
  'data-art-tier-status',
  'data-art-status',
];
const HINT_CASES = [
  {
    name: 'a status line joins the row note',
    title: 'Auto picks art.',
    statuses: ['No tiers in this copy.'],
    expected: 'Auto picks art. No tiers in this copy.',
  },
  {
    name: 'a status equal to the note is said once',
    title: 'Fill the screen.',
    statuses: ['Fill the screen.'],
    expected: 'Fill the screen.',
  },
  {
    name: 'an adopted tip is updated in place',
    tip: 'Fill the screen.',
    statuses: ['The browser refused fullscreen.'],
    expected: 'Fill the screen. The browser refused fullscreen.',
  },
];

function readText(relativePath)
{
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

function fakeRow({ title, tip })
{
  const attributes = new Map();
  if (title !== undefined)
  {
    attributes.set('title', title);
  }
  const dataset = {};
  if (tip !== undefined)
  {
    dataset.tip = tip;
  }
  return {
    dataset,
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value),
    hover: () => dataset.tip ?? attributes.get('title'),
  };
}

function fakeRoot(row, statuses)
{
  const nodes = statuses.map((text) => ({
    textContent: text,
    closest: () => row,
  }));
  row.querySelectorAll = () => nodes;
  return { querySelectorAll: () => nodes };
}

for (const hintCase of HINT_CASES)
{
  test(`settings row hint: ${hintCase.name}`, () =>
  {
    const row = fakeRow(hintCase);
    SyncSettingsRowHints(fakeRoot(row, hintCase.statuses));
    assert.equal(row.hover(), hintCase.expected);
  });
}

test('steady status lines are visually hidden, event lines stay drawn', () =>
{
  const uiCss = readText('../styles/ui.css');
  const pattern = /\.set-row :is\(([^)]*)\):not\(\[([\w-]+)\]\)\s*\{([^}]*)\}/;
  const rule = pattern.exec(uiCss);
  assert.ok(rule, 'the status-line rule exists');
  for (const attribute of STATUS_ATTRIBUTES)
  {
    assert.match(rule[1], new RegExp(`\\[${attribute}\\]`));
  }
  assert.equal(rule[2], STATUS_EVENT_ATTRIBUTE);
  assert.match(rule[3], /clip-path:\s*inset\(50%\)/);
  assert.doesNotMatch(rule[3], /display:\s*none/);
});

test('MarkStatusEvent sets and clears the event marker', () =>
{
  const statusLine = { dataset: {} };
  MarkStatusEvent(statusLine, true);
  assert.equal(statusLine.dataset.statusEvent, 'true');
  MarkStatusEvent(statusLine, false);
  assert.equal(statusLine.dataset.statusEvent, undefined);
  assert.equal(StatusEventAttribute(false), '');
  assert.equal(StatusEventAttribute(true), ` ${STATUS_EVENT_ATTRIBUTE}="true"`);
});

test('fullscreen and art status events are marked so they stay drawn', () =>
{
  const settingsSrc = readText('../src/ui/screens/settings.js');
  const artTierSrc = readText('../src/ui/artTier.js');
  const fullscreenMark = /MarkStatusEvent\(status, Boolean\(message\) \|\| !capability\.supported\)/;
  assert.match(settingsSrc, fullscreenMark);
  assert.match(settingsSrc, /StatusEventAttribute\(retryOffered\(\)\)/);
  assert.match(artTierSrc, /MarkStatusEvent\(statusLine, offered\)/);
});

test('an unsupported fullscreen row draws its reason on first render', () =>
{
  const unsupportedDocument = { documentElement: {} };
  const fullscreenRow = SETTINGS_ROWS.find((row) => row.key === 'fullscreen');
  const html = settingsRowHtml({}, fullscreenRow, unsupportedDocument);
  const reason = UiFullText('settings.fullscreen.unsupported');
  const drawn = new RegExp(`${STATUS_EVENT_ATTRIBUTE}="true"[^>]*>([^<]*)<`).exec(html);
  assert.ok(drawn, 'the status line carries the event marker');
  assert.equal(drawn[1], reason.replace(/"/g, '&quot;'));
});

test('renderSettings watches row hints and stops watching on cleanup', () =>
{
  const settingsSrc = readText('../src/ui/screens/settings.js');
  const start = settingsSrc.indexOf('export function renderSettings(');
  assert.ok(start >= 0, 'renderSettings exists');
  const body = settingsSrc.slice(start);
  const watch = /const (\w+) = WatchSettingsRowHints\(container\);/.exec(body);
  assert.ok(watch, 'renderSettings starts the row-hint watcher');
  const cleanup = /if \(lifecycleSentinel\.isConnected\) return;([\s\S]*?)obs\.disconnect\(\);/
    .exec(body);
  assert.ok(cleanup, 'the lifecycle cleanup exists');
  assert.match(cleanup[1], new RegExp(`\\b${watch[1]}\\(\\);`));
});

test('phone choice rows keep label and choices on one line', () =>
{
  const uiCss = readText('../styles/ui.css');
  const trail = /\.r-trail:has\(> \.choice-group\)\s*\{([^}]*)\}/.exec(uiCss);
  assert.ok(trail, 'the choice trail rule exists');
  assert.doesNotMatch(trail[1], /flex-basis:\s*100%/);
  assert.match(uiCss, /\.choice-group\s*\{[^}]*grid-auto-flow:\s*column/);
});

test('fullscreen status lines read their words from uiStrings', () =>
{
  const settingsSrc = readText('../src/ui/screens/settings.js');
  assert.doesNotMatch(settingsSrc, /'Fullscreen was refused by the browser/);
  assert.doesNotMatch(settingsSrc, /'Fullscreen is unavailable in this browser/);
  assert.doesNotMatch(settingsSrc, />On iPhone, use Safari/);
  assert.match(settingsSrc, /\$\{unsupportedFullscreenStatusHtml\(r\.key\)\}/);
  assert.ok(UiFullText('settings.fullscreen.unsupported'));
  assert.ok(UiFullText('settings.fullscreen.refused'));
});
