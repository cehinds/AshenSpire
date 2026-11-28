import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SyncSettingsRowHints } from '../src/ui/settingsRowHint.js';
import { UiFullText } from '../src/model/strings.js';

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

test('settings status lines are visually hidden but kept for screen readers', () =>
{
  const uiCss = readText('../styles/ui.css');
  const rule = /\.set-row\s*:is\(([^)]*)\)\s*\{([^}]*)\}/.exec(uiCss);
  assert.ok(rule, 'the status-line rule exists');
  for (const attribute of STATUS_ATTRIBUTES)
  {
    assert.match(rule[1], new RegExp(`\\[${attribute}\\]`));
  }
  assert.match(rule[2], /clip-path:\s*inset\(50%\)/);
  assert.doesNotMatch(rule[2], /display:\s*none/);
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
  assert.ok(UiFullText('settings.fullscreen.unsupported'));
  assert.ok(UiFullText('settings.fullscreen.refused'));
});
