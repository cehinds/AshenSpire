// An SP or MP typed into Studio's card editor is the price Studio shows and the game charges,
// even on a card the cost formula prices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import {
  ChargedCardCosts,
  ChargedCostReader,
  NormalizeStudioCosts,
  PinStudioMana,
  PinStudioStamina,
  StudioLiveCard,
} from '../tools/score-studio/studio/chargedCosts.js';
import {
  registries,
  studioCardOverrides,
} from '../tools/score-studio/studio/studioCore.js';

const FORMULA_CARD_ID = 'goreslash';
const STUDIO_PROFILE_ID = 'default';
const PINNED_MANA = 5;
const PINNED_STAMINA = 3;
const PROJECTED_STAMINA = 0;

function editedCard(pin)
{
  const card = structuredClone(registries.cards.get(FORMULA_CARD_ID));
  NormalizeStudioCosts(card);
  pin(card);
  return card;
}

function studioPrice(card)
{
  studioCardOverrides.set(FORMULA_CARD_ID, card);
  try
  {
    return ChargedCardCosts(FORMULA_CARD_ID);
  }
  finally
  {
    studioCardOverrides.delete(FORMULA_CARD_ID);
  }
}

// The game built from content whose card JSON holds the Studio edit, as a Save writes it.
function gamePrice(card)
{
  const profile = Profile.resolveGameProfile(STUDIO_PROFILE_ID);
  const cards = contentBundle.cards.map(shipped => shipped.id === FORMULA_CARD_ID
    ? card
    : shipped);
  const content = Profile.applyGameProfileToContent(
    {
      ...contentBundle,
      cards,
    },
    profile,
  );
  const game = Profile.bindGameProfileRegistries(createRegistries(content), profile);
  return ChargedCostReader(game)(FORMULA_CARD_ID);
}

test('the test card is priced by the cost formula', () =>
{
  const shipped = registries.cards.get(FORMULA_CARD_ID);
  assert.equal(shipped.staminaCost, undefined);
  assert.equal(shipped.costRule, undefined);
});

test('an MP edit on a formula-priced card is charged, and its SP stays the formula price', () =>
{
  const unedited = studioPrice(editedCard(() => {}));
  const card = editedCard(edited => PinStudioMana(edited, PINNED_MANA));
  const shown = studioPrice(card);
  assert.equal(shown.mana, PINNED_MANA);
  assert.equal(shown.stamina, unedited.stamina);
  assert.deepEqual(gamePrice(card), shown, 'the game charges what Studio shows');
});

test('an SP edit on a formula-priced card is charged', () =>
{
  const card = editedCard(edited => PinStudioStamina(edited, PINNED_STAMINA));
  const shown = studioPrice(card);
  assert.equal(shown.stamina, PINNED_STAMINA);
  assert.deepEqual(gamePrice(card), shown, 'the game charges what Studio shows');
});

test('the live copy keeps a pinned MP and drops the projection\'s stamped SP', () =>
{
  const pinned = editedCard(edited => PinStudioMana(edited, PINNED_MANA));
  const unpinned = editedCard(() => {});
  const projected = {
    id: FORMULA_CARD_ID,
    resourceCosts: {
      sp: PROJECTED_STAMINA,
      mp: PINNED_MANA,
    },
  };
  assert.deepEqual(StudioLiveCard(projected, pinned).resourceCosts, { mp: PINNED_MANA });
  assert.equal(StudioLiveCard(projected, unpinned).resourceCosts, undefined);
});
