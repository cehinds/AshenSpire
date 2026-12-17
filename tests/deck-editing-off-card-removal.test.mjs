// Owner 2026-11-28: "Disable deck editing, and turn back on card removal service from merchants."
// Deck editing is off by default (balanceDeck.json `editing`): no rest, Armoury or merchant door opens the editor.
// Every Core trader sells card removal (shops.json `cardRemoval`) at balance.shop removeBase + removeStep per removal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { contentBundle } from '../src/content/index.js';
import { balance } from '../src/content/balance.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState, validateRunShape } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import {
  gameProfileShopStock,
  gameProfileShopPurchasePlan,
  purchaseGameProfileShopOffer,
} from '../src/model/gameProfileRewards.js';
import { deckEditingOn } from '../src/model/deckRules.js';
import {
  armouryOpensDeckEditor,
  RestOpensDeckEditor,
  ShopDeckEditorOpen,
} from '../src/model/armouryRules.js';
import { deckEditorDoors } from '../src/ui/models/DeckEditorModel.js';
import { CARD_REMOVAL_OPTION, CardRemovalCandidates } from '../src/model/cardRemovalService.js';
import { CardRemovalRows } from '../src/ui/components/cardRemovalModal.js';
import { mountConfiguredShop } from '../src/ui/screens/shop.js';
import { ModalModelFor } from '../src/ui/models/ModalModel.js';
import { clearSelection } from '../src/ui/components/cardSelection.js';

const SHOP_ID = 'market';
const OFFER_ID = `shop:${SHOP_ID}`;
const DEFAULT_SETTINGS = Object.freeze({});
const EDITING_ON = Object.freeze({ deckEditing: true });
const RICH_PURSE = 100000;
const SEED = 71;

const profile = resolveGameProfile({ formatVersion: 1, core: 'ashen.core@2.0.0', modules: {} });
const registries = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);

function freshRun()
{
  const run = createRunState({ seed: SEED, classId: 'reaver', registries });
  run.cinders = RICH_PURSE;
  return run;
}

function stockedRun()
{
  const run = freshRun();
  const rng = createRng(SEED);
  const offer = gameProfileShopStock(registries, run, rng, { shopId: SHOP_ID });
  const index = offer.options.findIndex((option) => option.kind === CARD_REMOVAL_OPTION.kind);
  return {
    run,
    rng,
    offer,
    index,
  };
}

function withDom(fn)
{
  return withKitDom((dom) =>
  {
    dom.document.documentElement = dom.document.body;
    dom.document.getSelection = () => null;
    const before = globalThis.HTMLElement;
    globalThis.HTMLElement = dom.document.body.constructor;
    try
    {
      return fn(dom);
    }
    finally
    {
      clearSelection();
      if (before === undefined) delete globalThis.HTMLElement;
      else globalThis.HTMLElement = before;
    }
  });
}

test('deck editing is off by default, and only the authored value turns it on', () =>
{
  assert.equal(balance.deck.editing, false);
  assert.equal(deckEditingOn(DEFAULT_SETTINGS), false);
  assert.equal(deckEditingOn(EDITING_ON), true);
  assert.deepEqual({ ...deckEditorDoors({ settings: DEFAULT_SETTINGS }) }, { armoury: false, rest: false });
});

test('with the default settings no rest, Armoury or merchant door opens the deck editor', () =>
{
  const run = freshRun();
  assert.equal(RestOpensDeckEditor(run), true, 'Core edits at rest sites when editing is on');
  assert.equal(ShopDeckEditorOpen(run, DEFAULT_SETTINGS), false, 'no merchant deck door');
  assert.equal(ShopDeckEditorOpen(run, EDITING_ON), true, 'the door returns with editing on');
  assert.equal(armouryOpensDeckEditor(run, DEFAULT_SETTINGS), false, 'no Armoury deck door');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(RestOpensDeckEditor\(run\)\) return Object\.freeze\(\{ armoury: false, rest: deckEditingOn\(settings\) \}\);/);
  assert.match(main, /onEditDeck: ShopDeckEditorOpen\(run, saves\.loadMeta\(\)\.settings \|\| \{\}\)/);
});

test('a Core trader stocks card removal at the balance price', () =>
{
  const { offer, index } = stockedRun();
  assert.ok(index >= 0, 'the removal shelf is laid out');
  assert.equal(offer.options[index].price, balance.shop.removeBase);
  assert.equal(offer.options[index].usesLeft, 1);
});

test('buying card removal takes the chosen card out, charges its price and raises the next one', () =>
{
  const { run, rng, index } = stockedRun();
  const target = CardRemovalCandidates(run)[0];
  const deckBefore = run.deck.length;
  const quote = gameProfileShopPurchasePlan(registries, run, SHOP_ID, index);
  assert.equal(quote.ok, true, quote.reason);
  const receipt = purchaseGameProfileShopOffer(registries, run, SHOP_ID, index, rng, { ...quote, instanceId: target.instanceId });
  assert.equal(receipt.removedInstanceId, target.instanceId);
  assert.equal(run.deck.length, deckBefore - 1);
  assert.equal(run.deck.some((card) => card.instanceId === target.instanceId), false);
  assert.equal(run.cinders, RICH_PURSE - balance.shop.removeBase);
  assert.equal(run.removesPurchased, 1);
  assert.deepEqual(validateRunShape(run), [], 'the run still validates');
  assert.equal(gameProfileShopPurchasePlan(registries, run, SHOP_ID, index).price, balance.shop.removeBase + balance.shop.removeStep);
  assert.equal(gameProfileShopPurchasePlan(registries, run, SHOP_ID, index).reason, 'This offer is sold out.');
});

test('card removal refuses an item-owned card, a missing pick and a one-card deck', () =>
{
  const { run, rng, index } = stockedRun();
  const quote = gameProfileShopPurchasePlan(registries, run, SHOP_ID, index);
  assert.throws(() => purchaseGameProfileShopOffer(registries, run, SHOP_ID, index, rng, quote), /Choose a card to remove/);
  const granted = run.deck.find((card) => card.grantedBy);
  if (granted)
  {
    const refused = gameProfileShopPurchasePlan(registries, run, SHOP_ID, index, { instanceId: granted.instanceId });
    assert.equal(refused.reason, 'That card cannot be removed.');
  }
  run.deck = run.deck.slice(0, 1);
  assert.equal(gameProfileShopPurchasePlan(registries, run, SHOP_ID, index).reason, 'You have no card to remove.');
  assert.equal(run.cinders, RICH_PURSE, 'nothing was charged');
});

test('the merchant lays out the Remove service and no deck door with the default settings', () => withDom(() =>
{
  const { run, rng, offer, index } = stockedRun();
  const app = document.createElement('main');
  document.body.append(app);
  mountConfiguredShop(app, {
    registries,
    run,
    offer,
    meta: { settings: {} },
    onTake: (at, quote) => purchaseGameProfileShopOffer(registries, run, SHOP_ID, at, rng, quote),
    onSell() {},
    onLeave() {},
    onEditDeck: ShopDeckEditorOpen(run, DEFAULT_SETTINGS) ? () => {} : null,
  });
  assert.equal(app.querySelector('[data-shop-category="deck"]'), null, 'no deck-edit button on the dock');
  assert.ok(app.querySelector('[data-shop-category="cardRemovals"]'), 'the REMOVE tab is on the dock');
  const removalRow = app.querySelector(`[data-shop-shelf="cardRemovals"] [data-shop-key="buy:${index}"]`);
  assert.ok(removalRow, 'the Remove service row is laid out');
  assert.match(removalRow.outerHTML, /<h3>Remove a card<\/h3>/);
  assert.match(removalRow.outerHTML, /Buy · 450 cinders/);
  assert.ok(CardRemovalRows(registries, run).length > 0, 'the pick lists the deck cards');
  assert.doesNotThrow(() => ModalModelFor('cardRemovalPick'), 'the pick is a registered modal kind');
}));

test('a used-up removal row reads Sold out, not the next price', () => withDom(() =>
{
  const { run, rng, offer, index } = stockedRun();
  const target = CardRemovalCandidates(run)[0];
  const quote = gameProfileShopPurchasePlan(registries, run, SHOP_ID, index);
  purchaseGameProfileShopOffer(registries, run, SHOP_ID, index, rng, { ...quote, instanceId: target.instanceId });
  const app = document.createElement('main');
  document.body.append(app);
  mountConfiguredShop(app, {
    registries,
    run,
    offer: run.gameProfileRewardOffers[OFFER_ID],
    meta: { settings: {} },
    onTake() {},
    onSell() {},
    onLeave() {},
  });
  const removalRow = app.querySelector(`[data-shop-key="buy:${index}"]`);
  const nextPrice = `${balance.shop.removeBase + balance.shop.removeStep} cinders`;
  assert.match(removalRow.outerHTML, /merchant-offer-price">Sold out</);
  assert.equal(removalRow.outerHTML.includes(nextPrice), false, 'the next price is not listed');
  assert.ok(offer, 'the stock was rolled');
}));

test('a trader stocked earlier quotes the stepped price after a removal bought elsewhere', () =>
{
  const run = freshRun();
  const rng = createRng(SEED);
  const shopA = 'trader-a';
  const shopB = 'trader-b';
  const removalAt = (stock) => stock.options.findIndex((option) => option.kind === CARD_REMOVAL_OPTION.kind);
  const stockA = gameProfileShopStock(registries, run, rng, { shopId: shopA });
  const stockB = gameProfileShopStock(registries, run, rng, { shopId: shopB });
  const indexA = removalAt(stockA);
  const indexB = removalAt(stockB);
  assert.equal(gameProfileShopPurchasePlan(registries, run, shopB, indexB).price, balance.shop.removeBase);
  const quoteA = gameProfileShopPurchasePlan(registries, run, shopA, indexA);
  const target = CardRemovalCandidates(run)[0];
  purchaseGameProfileShopOffer(registries, run, shopA, indexA, rng, { ...quoteA, instanceId: target.instanceId });
  const quoteB = gameProfileShopPurchasePlan(registries, run, shopB, indexB);
  const stepped = balance.shop.removeBase + balance.shop.removeStep;
  assert.equal(quoteB.price, stepped, 'B quotes the stepped price');
  const cindersBefore = run.cinders;
  const next = CardRemovalCandidates(run)[0];
  purchaseGameProfileShopOffer(registries, run, shopB, indexB, rng, { ...quoteB, instanceId: next.instanceId });
  assert.equal(run.cinders, cindersBefore - stepped, 'B charges the stepped price');
});
