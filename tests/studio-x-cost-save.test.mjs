// Studio's cost normalizer keeps an X card's X, so a Studio Save writes X back, not 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NormalizeStudioCosts } from '../tools/score-studio/studio/chargedCosts.js';
import { registries } from '../tools/score-studio/studio/studioCore.js';
import {
  StudioSaveData,
  StudioSaveDocument,
  StudioSaveFileNames,
} from '../tools/score-studio/studioSaveFiles.js';

const X_COST = 'X';
const SAVED_AT = '2026-11-29T00:00:00.000Z';

function xCards()
{
  return registries.cards
    .all()
    .filter(card => card.cost === X_COST);
}

function savedCards(cards)
{
  const document = StudioSaveDocument(
    StudioSaveFileNames.Cards,
    {
      cards,
      removedCardIds: [],
    },
    SAVED_AT,
  );
  const reloaded = JSON.parse(JSON.stringify(document));
  return StudioSaveData(StudioSaveFileNames.Cards, reloaded).cards;
}

test('the shipped game has X cards for this test to cover', () =>
{
  assert.ok(xCards().length > 0);
});

test('normalizing and saving an X card keeps its cost X', () =>
{
  const normalized = xCards().map(card =>
  {
    const copy = structuredClone(card);
    NormalizeStudioCosts(copy);
    return copy;
  });
  for (const card of savedCards(normalized))
  {
    assert.equal(card.cost, X_COST, `${card.id} keeps cost X after a Save`);
    const shipped = registries.cards.get(card.id);
    assert.equal(card.staminaCost, shipped.staminaCost, `${card.id} keeps its authored SP field`);
  }
});
