import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { balance } from '../src/content/balance.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
  applyGameProfileToContent,
  bindGameProfileRegistries,
  resolveGameProfile,
} from '../src/model/gameProfile.js';
import {
  playingCardDefinition,
  playingCardModel,
} from '../src/model/playingCard.js';
import {
  MergeRailSettings,
  ResolveRailConfig,
} from '../src/model/cardIconRailConfig.js';
import { HasTagSymbol, IconIdFor, ShapeFor } from '../src/ui/components/cardIconGlyphs.js';
import { cardSideTags } from '../src/ui/components/cardTagSymbols.js';
import {
  CardIconRailRows,
  CardTagRailHtml,
} from '../src/ui/components/cardIconRail.js';
import { POISE_ON_MODULES } from './helpers/poise-on.mjs';

const WILDCARD = '*';
const DEFAULT_TEMPLATE = 'default';
const railDocument = balance.cardIconRail;
const defaultConfig = ResolveRailConfig(railDocument, DEFAULT_TEMPLATE);
const cases = JSON.parse(readFileSync(
  new URL('./fixtures/card-icon-rail-cases.json', import.meta.url),
  'utf8',
)).cases;

const profile = resolveGameProfile({
  formatVersion: 1,
  core: 'ashen.core@2.0.0',
  modules: { ...POISE_ON_MODULES },
});
const shipped = bindGameProfileRegistries(
  createRegistries(applyGameProfileToContent(contentBundle, profile)),
  profile,
);

function matches(pattern, tagId)
{
  return pattern.endsWith(WILDCARD)
    ? tagId.startsWith(pattern.slice(0, -1))
    : pattern === tagId;
}

// The place a tag has in the config: its group, then its spot inside that group's list.
function configRank(tag)
{
  for (const [groupIndex, group] of defaultConfig.groups.entries())
  {
    const patternIndex = group.tags.findIndex(pattern => matches(pattern, tag.id));
    if (patternIndex !== -1)
    {
      return [groupIndex, patternIndex];
    }
  }
  return [defaultConfig.groups.length, 0];
}

function expectedAfter(before, markupOf)
{
  const ranked = before
    .map((tag, position) => ({
      tag,
      position,
      rank: configRank(tag),
    }))
    .sort((left, right) =>
    {
      return left.rank[0] - right.rank[0]
        || left.rank[1] - right.rank[1]
        || left.position - right.position;
    });
  const seen = new Set();
  const kept = [];
  for (const entry of ranked)
  {
    const markup = markupOf(entry.tag);
    if (!seen.has(markup))
    {
      seen.add(markup);
      kept.push(entry.tag.id);
    }
  }
  return kept;
}

test('the default template only merges and orders: no cap, hide or assignment trims it', () =>
{
  const { hide, groupMax } = defaultConfig;
  assert.equal(defaultConfig.activeTemplate ?? railDocument.activeTemplate, DEFAULT_TEMPLATE);
  assert.equal(defaultConfig.dedupeByIcon, true);
  assert.ok(defaultConfig.maxIcons >= defaultConfig.selectionLimit);
  for (const group of defaultConfig.groups)
  {
    assert.ok(groupMax[group.id] >= defaultConfig.selectionLimit, group.id);
  }
  assert.equal(hide.footerWord, false);
  assert.deepEqual(hide.icons, []);
  assert.deepEqual(hide.tags, []);
});

test('on every shipped card the default rail is the old icon list, deduped and ordered', () =>
{
  const cardIds = shipped.cards.ids();
  assert.ok(cardIds.length > 0, 'the shipped card list is not empty');
  for (const cardId of cardIds)
  {
    const definition = playingCardDefinition(shipped, { cardId });
    const model = playingCardModel(shipped, { cardId });
    const before = cardSideTags(model, definition, shipped);
    const rows = CardIconRailRows(before, defaultConfig);
    const markups = rows.map(row => row.markup);
    assert.equal(new Set(markups).size, markups.length, 'no icon shows twice: ' + cardId);
    const beforeMarkups = new Set(before.map(ShapeFor));
    assert.deepEqual(new Set(markups), beforeMarkups, 'only duplicates go: ' + cardId);
    const expected = expectedAfter(before, ShapeFor);
    assert.deepEqual(rows.map(row => row.tag.id), expected, 'order follows the config: ' + cardId);
  }
});

test('a merged icon keeps the tooltip of every tag it stands for', () =>
{
  const tags = [
    {
      id: 'camp:physical',
      label: 'Physical',
      blurb: 'Physical blurb.',
    },
    {
      id: 'status:vulnerable',
      label: 'Vulnerable',
      blurb: 'Vulnerable blurb.',
    },
  ];
  const html = CardTagRailHtml(tags, null, { config: defaultConfig });
  assert.equal((html.match(/data-tag-id=/g) || []).length, 1);
  assert.match(html, /Physical blurb\./);
  assert.match(html, /Vulnerable blurb\./);
});

for (const railCase of cases)
{
  test(`rail rule: ${railCase.name}`, () =>
  {
    const labels = railCase.labels || {};
    const tags = railCase.tags.map(id => ({
      id,
      label: labels[id] || id.split(':').at(-1),
    }));
    const config = MergeRailSettings(defaultConfig, railCase.settings);
    const rows = CardIconRailRows(tags, config, railCase.footerWords || []);
    assert.deepEqual(rows.map(row => row.tag.id), railCase.shown);
  });
}

test('a template holds only overrides: resolving it changes just those keys', () =>
{
  for (const [templateId, template] of Object.entries(railDocument.templates))
  {
    const resolved = ResolveRailConfig(railDocument, templateId);
    for (const key of Object.keys(railDocument.base))
    {
      if (!(key in template.overrides))
      {
        assert.deepEqual(resolved[key], railDocument.base[key], `${templateId}.${key}`);
      }
    }
  }
});

test('Wave / AOE cards carry a dedicated AOE icon on the card rail', () =>
{
  assert.equal(HasTagSymbol('targeting:area'), true);
  assert.equal(IconIdFor({ id: 'targeting:area' }), 'aoe');
  assert.equal(IconIdFor({ id: 'targeting.allEnemies' }), 'aoe');
  assert.equal(IconIdFor({ id: 'delivery:area' }), 'aoe');
  const waveDef = {
    type: 'attack',
    tags: ['camp:spell', 'school:fire', 'damage:fire', 'targeting:area', 'targeting.allEnemies'],
    effects: [{ op: 'damage', target: 'allEnemies', amount: 6 }],
  };
  const waveModel = {
    tags: [
      { id: 'camp:spell', label: 'Spell' },
      { id: 'damage:fire', label: 'Fire' },
      { id: 'targeting:area', label: 'Area (AOE)', blurb: 'Hits all enemies (Area of Effect).' },
    ],
  };
  const sideTags = cardSideTags(waveModel, waveDef, shipped);
  assert.ok(sideTags.some(tag => tag.id === 'targeting:area'), 'cardSideTags includes targeting:area');
  const rows = CardIconRailRows(sideTags, defaultConfig);
  const aoeRow = rows.find(row => row.tag.id === 'targeting:area');
  assert.ok(aoeRow, 'CardIconRailRows includes the AOE row');
  assert.equal(aoeRow.iconId, 'aoe');
  const html = CardTagRailHtml(sideTags, null, { config: defaultConfig });
  assert.match(html, /data-icon-id="aoe"/);
  assert.match(html, /Area \(AOE\)/);
});
