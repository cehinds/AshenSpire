// Merchant and Shrine spacing (playtest 2026-11-28): panels are as tall as their content, the
// Merchant rows keep their size when the frame shrinks, and failed art takes no room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { MerchantRowHeightPx, MerchantShelfVars } from '../src/ui/models/ShopWorkspaceModel.js';
import { uiConfig } from '../src/config/generated/ui.js';

const ROWS = uiConfig.screens.shop.sizing.merchantRows;
const SHOP_CONFIG = '../content/config/ui/screens/shop.json';
const POLISH_CSS = readFileSync(new URL('../styles/player-polish.css', import.meta.url), 'utf8');
const PORT_CASES = [
  {
    portPx: 420,
    zoom: 1,
  },
  {
    portPx: 300,
    zoom: 1,
  },
  {
    portPx: 120,
    zoom: 1,
  },
  {
    portPx: 500,
    zoom: 1.25,
  },
];
const ART_COMPONENTS = [
  'src/ui/components/scenePainting.js',
  'src/ui/components/servicePortrait.js',
];
const CSS_RULES = [
  /\.shop-workspace\.merchant-workspace:not\(\.blacksmith-workspace\) > \.shop-frame\s*\{\s*flex: 0 1 auto;/,
  /\.rest-screen\.choice-screen \.rest-door\s*\{\s*height: auto;/,
  /:is\(\.polish-scene-painting, \.service-portrait\)\[hidden\],/,
  /\[data-composition\] :is\(\.rest-screen, \.event-screen\) \.polish-scene-painting\[hidden\]\s*\{\s*display: none;/,
  /\.rest-door > \.modal-head \.modal-head-id h2\s*\{\s*white-space: nowrap;/,
];

// The formula the screen used before the values moved to config.
function legacyRowHeightPx(portPx, zoom)
{
  return Math.max(72 / zoom, Math.floor((portPx - 6 * 4 - 4) / 5));
}

test('merchant row height with no slack matches the old five-row rule', () =>
{
  for (const { portPx, zoom } of PORT_CASES)
  {
    assert.equal(MerchantRowHeightPx({ portPx, slackPx: 0, zoom }), legacyRowHeightPx(portPx, zoom));
  }
});

test('a shrunken frame keeps the rows it had at full height', () =>
{
  const fullPortPx = 420;
  const fullRowPx = MerchantRowHeightPx({ portPx: fullPortPx });
  const offers = 3;
  const shelfPx = offers * fullRowPx + (offers - 1) * ROWS.gapPx + ROWS.shelfPaddingPx;
  const slackPx = fullPortPx - shelfPx;
  assert.equal(MerchantRowHeightPx({ portPx: shelfPx, slackPx }), fullRowPx);
});

test('shelf CSS spacing comes from the same config as the row height', () =>
{
  const vars = MerchantShelfVars();
  assert.equal(vars['--merchant-row-gap'], `${ROWS.gapPx}px`);
  assert.equal(vars['--merchant-shelf-padding'], `${ROWS.shelfPaddingPx / 2}px`);
  assert.doesNotMatch(POLISH_CSS, /grid-auto-rows:var\(--merchant-row-height,110px\); gap:6px/);
  assert.match(POLISH_CSS, new RegExp(`var\\(--merchant-row-gap, ${vars['--merchant-row-gap']}\\)`));
  assert.match(POLISH_CSS, new RegExp(`var\\(--merchant-shelf-padding, ${vars['--merchant-shelf-padding']}\\)`));
});

test('narrow merchant tabs keep their label size and wrap instead of clipping', () =>
{
  const dockRule = /\.merchant-category-dock\s*\{\s*flex-wrap: wrap;/;
  assert.match(POLISH_CSS, dockRule);
  assert.doesNotMatch(POLISH_CSS, /\.shop-railitem\s*\{[^}]*font-size: calc\(10px/);
});

test('merchantRows carries a $note in source that never reaches the game', () =>
{
  const source = JSON.parse(readFileSync(new URL(SHOP_CONFIG, import.meta.url), 'utf8'));
  assert.equal(typeof source.sizing.merchantRows.$note, 'string');
  assert.equal('$note' in ROWS, false);
});

test('failed scene and portrait art hide their figure', () =>
{
  for (const path of ART_COMPONENTS)
  {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.match(source, /hideOnError\(/, `${path} hides its figure when the art fails`);
  }
});

test('merchant and shrine panels size to content and keep the status on the title line', () =>
{
  for (const rule of CSS_RULES)
  {
    assert.match(POLISH_CSS, rule);
  }
});
