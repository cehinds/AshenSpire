// src/model/cardRemovalService.js — the trader's paid card removal (owner 2026-11-28).
//
// A trader whose shops content carries `cardRemoval.enabled` stocks one removal shelf per visit. Buying it takes one
// card out of the deck for `balance.shop.removeBase` plus `removeStep` per removal bought this run. Item-owned cards
// and a deck's last card are never removed (cardRemoval.js). Pure model: no document.
import { canRemoveDeckCard, removeDeckCard } from './cardRemoval.js';
import { PricedShops } from './liveShopPrices.js';
import { shopSentence } from './shopKinds.js';

/** The option a trader shelf carries for this service. */
export const CARD_REMOVAL_OPTION = Object.freeze({ kind: 'cardRemovals', id: 'cardRemoval' });

const DEFAULT_USES = 1;
const SMALLEST_DECK_AFTER_REMOVAL = 1;
// The refusals' uiStrings rows.
export const CARD_REMOVAL_REFUSALS = Object.freeze({
  noCard: 'cardRemoval.refuse.noCard',
  notRemovable: 'cardRemoval.refuse.notRemovable',
  noPick: 'cardRemoval.refuse.noPick',
});

/** CardRemovalRule(run) -> { uses } when the run's shops content turns the service on, else null. */
export function CardRemovalRule(run)
{
  const row = PricedShops(run)?.cardRemoval;
  if (!row || typeof row !== 'object' || row.enabled !== true)
  {
    return null;
  }
  const uses = Number.isSafeInteger(row.uses) && row.uses > 0
    ? row.uses
    : DEFAULT_USES;
  return { uses };
}

/** CardRemovalCandidates(run) -> the deck cards removal may take; none while the deck holds only one card. */
export function CardRemovalCandidates(run)
{
  const deck = Array.isArray(run?.deck)
    ? run.deck
    : [];
  if (deck.length <= SMALLEST_DECK_AFTER_REMOVAL)
  {
    return [];
  }
  return deck.filter(canRemoveDeckCard);
}

/** CardRemovalPrice(registries, run) -> the next removal's price, raised by each removal bought this run. */
export function CardRemovalPrice(registries, run)
{
  const shop = registries.balance.shop;
  const bought = Number.isSafeInteger(run.removesPurchased)
    ? run.removesPurchased
    : 0;
  return shop.removeBase + shop.removeStep * bought;
}

/** Whether a fresh trader stock lays out the removal shelf. */
export function VendorStocksCardRemoval(run)
{
  return !!CardRemovalRule(run) && CardRemovalCandidates(run).length > 0;
}

/** The shelf a trader stocks: `{ ...CARD_REMOVAL_OPTION, price, usesLeft }`. */
export function CardRemovalShelf(registries, run)
{
  return {
    ...CARD_REMOVAL_OPTION,
    price: CardRemovalPrice(registries, run),
    usesLeft: CardRemovalRule(run).uses,
  };
}

/** The uses a saved shelf has left (an absent count reads 1). */
export const CardRemovalUsesLeft = (shelf) => (Number.isSafeInteger(shelf?.usesLeft)
  ? Math.max(0, shelf.usesLeft)
  : DEFAULT_USES);

/** CardRemovalRefusal(run, instanceId) -> '' when removal may take this card, else one sentence. */
export function CardRemovalRefusal(run, instanceId)
{
  if (!CardRemovalCandidates(run).length)
  {
    return shopSentence(CARD_REMOVAL_REFUSALS.noCard);
  }
  if (typeof instanceId !== 'string')
  {
    return '';
  }
  const chosen = CardRemovalCandidates(run).some((card) => card.instanceId === instanceId);
  return chosen
    ? ''
    : shopSentence(CARD_REMOVAL_REFUSALS.notRemovable);
}

/**
 * RemoveCardForService(run, instanceId) -> the removed card. Mutates `run` (callers wanting all-or-nothing
 * hand a clone): the card leaves the deck and the run counts one more removal bought.
 */
export function RemoveCardForService(run, instanceId)
{
  const card = CardRemovalCandidates(run).find((candidate) => candidate.instanceId === instanceId);
  if (!card || !removeDeckCard(run, instanceId, { keepOne: true }))
  {
    throw new Error(shopSentence(CARD_REMOVAL_REFUSALS.notRemovable));
  }
  const bought = Number.isSafeInteger(run.removesPurchased)
    ? run.removesPurchased
    : 0;
  run.removesPurchased = bought + 1;
  return card;
}
