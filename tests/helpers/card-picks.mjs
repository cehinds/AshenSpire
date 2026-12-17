// Picks a real Core card by what it is (its old maneuver and its effects), never by id, so a
// Score Studio card edit cannot break the test that uses it (testsNameNoCards).
import { readFileSync } from 'node:fs';
import { configuredStance } from '../../src/model/profileStance.js';

const STARTER_DECK = JSON.parse(
  readFileSync(new URL('../../games/ashenspire/packs/core/starterDeck.json', import.meta.url), 'utf8'),
);
const SHARED_GROUP = 'shared';

// The shipped Core starter cards, in deck order: the cards a Core fight really deals.
function starterCardIds()
{
  return STARTER_DECK[SHARED_GROUP].map(row => row.card);
}

function effectOps(def)
{
  return (def?.effects || []).map(effect => effect?.op);
}

function matches(def, pick)
{
  if (pick.maneuver && configuredStance(def) !== pick.maneuver)
  {
    return false;
  }
  const ops = effectOps(def);
  const hasAll = (pick.withOps || []).every(op => ops.includes(op));
  const hasNone = (pick.withoutOps || []).every(op => !ops.includes(op));
  const typed = !pick.type || def.type === pick.type;
  return hasAll && hasNone && typed;
}

/**
 * The first Core starter card that fits `pick`: { maneuver, type, withOps, withoutOps }.
 * Throws when none fits, so a content change that removes every such card fails loudly.
 */
export function PickCard(registries, pick)
{
  const card = starterCardIds()
    .filter(id => registries.cards.has(id))
    .map(id => registries.cards.get(id))
    .find(def => matches(def, pick));
  if (!card)
  {
    throw new Error(`No Core starter card fits ${JSON.stringify(pick)}`);
  }
  return card;
}

/** The id of the card PickCard finds, for the APIs that take a card id. */
export function PickCardId(registries, pick)
{
  return PickCard(registries, pick).id;
}
