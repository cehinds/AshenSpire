// tests/checkers/studioCostsMatchFight.mjs — the SP and MP Studio's card editor shows are the fight's.
// Studio prices its cost-normalized copy of each card; the fight prices the card the game ships.

import {
  ChargedCostReader,
  IsXCostCard,
  NormalizeStudioCosts,
} from '../../tools/score-studio/studio/chargedCosts.js';
import {
  studioCardOverrides,
  studioRegistries,
} from '../../tools/score-studio/studio/studioCore.js';
import { GameRegistries } from './gameRegistries.mjs';
import { SingleData } from './load.mjs';

const GAME_CONFIG = 'game';
const EDITS_CONFIG = 'studioEdits';
const NAME_SEPARATOR = ' › ';
const PRICE_FIELDS = Object.freeze([
  'stamina',
  'mana',
]);

// The card as Studio's editor holds it: the shipped card, any planted edit, costs normalized.
function studioCard(cardId, editsById)
{
  const card = {
    ...structuredClone(studioRegistries.cards.get(cardId)),
    ...editsById.get(cardId),
  };
  NormalizeStudioCosts(card);
  return card;
}

function studioPrice(studioReader, cardId, editsById)
{
  studioCardOverrides.set(cardId, studioCard(cardId, editsById));
  try
  {
    return studioReader(cardId);
  }
  finally
  {
    studioCardOverrides.delete(cardId);
  }
}

function priceOrError(read)
{
  try
  {
    return read();
  }
  catch (error)
  {
    return { error: error.message };
  }
}

function fieldResult(cardId, field, shown, charged)
{
  return {
    name: `${cardId}${NAME_SEPARATOR}${field}`,
    ok: shown[field] !== undefined && shown[field] === charged[field],
    detail: `Studio ${JSON.stringify(shown[field] ?? shown.error)}, `
      + `fight ${JSON.stringify(charged[field] ?? charged.error)}`,
  };
}

function cardResults(readers, cardId, editsById)
{
  const shown = priceOrError(() => studioPrice(readers.studio, cardId, editsById));
  const charged = priceOrError(() => readers.fight(cardId));
  return PRICE_FIELDS.map(field => fieldResult(cardId, field, shown, charged));
}

function pricedCardIds(registries)
{
  return registries.cards
    .ids()
    .filter(cardId => !IsXCostCard(registries.cards.get(cardId)));
}

export function Check({ configs })
{
  const registries = GameRegistries(configs, GAME_CONFIG);
  const edits = SingleData(configs, EDITS_CONFIG);
  const editsById = new Map(edits.map(edit => [
    edit.id,
    edit,
  ]));
  const readers = {
    studio: ChargedCostReader(studioRegistries),
    fight: ChargedCostReader(registries),
  };
  return pricedCardIds(registries).flatMap(cardId => cardResults(readers, cardId, editsById));
}
