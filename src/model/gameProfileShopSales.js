// Every vendor buys (owner, 2026-11-20): a configured merchant trades against its persisted offer; a Blacksmith, or a
// trader's own workshop while it is open, against its visit stock (`run.shopStock`, kind 'blacksmith'). Either way the
// sale is the same plan/commit pair, priced the same, and bumps the trading stock's `tradeRevision`.
import { gameContent, gameModule } from './gameProfile.js';
import { armamentSalePlan, commitArmamentSale } from './armamentTrading.js';
import { consumableSalePlan, commitConsumableSale } from './consumables.js';
import { removeOwnedRelic, spendClassRewardItem } from './classRewardProvenance.js';
import { reconcileRunLoadoutHp } from './loadout/cardMods.js';
import { syncFlaskGrowth } from './flaskgrowth.js';
import { flaskKindOf } from './gracerefill.js';
import { ownerItemRef } from './cardMounts.js';
import { pieceItemRef } from './loadout.js';
import { mountRows } from './cardExtraction.js';
import { syncZones } from './state.js';
import { gameProfileWeaponArtIds } from './gameProfileRewards.js';
import { RankedCardPrice } from './rankedCardPrice.js';
import { upgradeStepsOf } from './cardUpgrade.js';
import { VisibleCardRank } from './cardRank.js';

const revision = stock => stock?.tradeRevision || 0;
/** The stock a sale at `shopId` trades against: the trader's workshop or a Blacksmith visit when one is open, else the merchant's offer. */
export function VendorSaleStock(run, shopId) {
  const offer = run.gameProfileRewardOffers?.[`shop:${shopId}`];
  const smith = run.shopStock?.kind === 'blacksmith' ? run.shopStock : null;
  if (smith && (run.gameProfileTraderSmith === shopId || !offer)) return smith;
  return offer?.source === 'shop' ? offer : null;
}
const tableKinds = { weapons: 'armament', armor: 'armour', relics: 'relic', potions: 'flask', combatCards: 'card', weaponArts: 'weaponArt' };
const CARD_SALE_KINDS = new Set(['combatCards', 'weaponArts']);
/**
 * A card's sale (owner, 2026-11-23): `balance.shop.cardSellMultiplier` times the ordinary sale, never above the buy-price
 * basis the sale is figured from, so buying a card and selling it back never profits. Other kinds keep the ordinary sale.
 */
function CardSalePrice(registries, sale, basis) {
  const multiplier = registries.balance.shop.cardSellMultiplier;
  return Number.isFinite(multiplier) && multiplier > 0 ? Math.min(Math.floor(sale * multiplier), basis) : sale;
}
function salePrice(registries, run, stock, kind, def, item = null) {
  const table = gameModule(run, 'shops')?.priceTable ?? gameContent(run, 'shops')?.priceTable;
  const row = table?.[tableKinds[kind]], range = Array.isArray(row) ? row : row?.[def?.rarity] ?? row?.common;
  // A card's basis is its rank-raised buy price (rankedCardPrice.js), so the card sale cap reads the rank too.
  const minimum = CARD_SALE_KINDS.has(kind) ? RankedCardPrice(run, range?.[0] ?? stock.price, item) : range?.[0] ?? stock.price;
  const paid = run.gameProfileShopPurchasePrices?.[`${kind}:${def?.id}`];
  const basis = Number.isSafeInteger(paid) && paid >= 0 ? Math.min(minimum, paid) : minimum;
  const fraction = registries.balance.shop.sellFraction;
  if (!(Number.isSafeInteger(basis) && basis >= 0 && fraction > 0 && fraction < 1)) return 0;
  const sale = Math.floor(basis * fraction);
  return CARD_SALE_KINDS.has(kind) ? CardSalePrice(registries, sale, basis) : sale;
}
function withMerchant(run, stock) {
  const draft = structuredClone(run);
  draft.shopStock = { tradeRevision: revision(stock) };
  return draft;
}
export function gameProfileShopSalePlan(registries, run, shopId, kind, identity) {
  const stock = VendorSaleStock(run, shopId);
  let def, item, detail, reason = '';
  if (kind === 'weapons') {
    detail = armamentSalePlan(registries, withMerchant(run, stock), identity);
    def = detail.def; reason = detail.reason; item = { id: identity, signature: detail.signature };
  } else if (kind === 'armor') {
    item = (run.loadout?.boughtArmour || []).find(row => `${row.classId}:${row.id}` === identity);
    def = (registries.equipment.armour || []).find(row => `${row.classId}:${row.id}` === identity);
    if (def) {
      const itemRef = pieceItemRef(def);
      detail = { itemRef, tier: run.itemUpgradeLevels?.[itemRef] || 0, mounts: mountRows(registries, run, { itemRef, piece: def }).filter(row => row.cardId) };
    }
    if (def?.classId === run.class && Object.values(run.loadout?.sets || {}).some(ids => ids.includes(def.id))) reason = 'Unequip this armour from every set before selling.';
    if (item?.legacy) reason = 'This armour cannot be sold.';
    if (!item) reason = 'This armour is no longer in your inventory.';
  } else if (kind === 'relics') {
    def = registries.relics.has(identity) ? registries.relics.get(identity) : null;
    item = run.relics?.includes(identity) ? identity : null;
  } else if (kind === 'potions') {
    item = run.flasks?.[identity];
    def = item && registries.flasks.has(item.flaskId) ? registries.flasks.get(item.flaskId) : null;
    if (def && flaskKindOf(def) !== 'utility') reason = 'Your refillable flasks cannot be sold.';
  } else if (kind === 'consumables') {
    detail = consumableSalePlan(registries, withMerchant(run, stock), identity);
    def = detail.def; reason = detail.reason; item = { id: identity, count: run.consumables?.[identity] };
  } else if (kind === 'combatCards' || kind === 'weaponArts') {
    item = run.sideboard?.find(card => card.instanceId === identity);
    def = item && registries.cards.has(item.cardId) ? registries.cards.get(item.cardId) : null;
    if (item?.grantedBy || item?.sourceArmamentId || item?.equipmentRole || item?.equipmentAttackSlotId) reason = 'Equipment-bound cards cannot be sold.';
  }
  const price = kind === 'consumables' ? detail?.price : salePrice(registries, run, stock || {}, kind, def, item);
  if (!stock) reason = 'Visit a vendor to sell items.';
  else if (!def || !item) reason ||= 'This item is no longer in your inventory.';
  else if (!Number.isSafeInteger(price) || price <= 0) reason ||= 'The merchant is not buying this item.';
  else if (!Number.isSafeInteger(run.cinders) || !Number.isSafeInteger(run.cinders + price)) reason ||= 'Cinder balance is invalid.';
  const signature = JSON.stringify([item, kind === 'armor' && [run.itemUpgradeLevels?.[pieceItemRef(def)], run.itemMounts?.[pieceItemRef(def)]]]);
  return { ok: !reason, reason, shopId, kind, identity, def, price, revision: revision(stock), signature,
    ...(['weapons', 'armor'].includes(kind) && detail ? { itemRef: detail.itemRef, tier: detail.tier, mounts: detail.mounts } : {}) };
}
export function gameProfileShopSalePlans(registries, run, shopId) {
  const arts = gameProfileWeaponArtIds(registries, run);
  const entries = [
    ...(run.loadout?.storage || []).map(id => ['weapons', id]),
    ...(run.loadout?.boughtArmour || []).filter(row => !row?.legacy).map(row => ['armor', `${row.classId}:${row.id}`]),
    ...(run.relics || []).map(id => ['relics', id]),
    ...(run.flasks || []).map((_, index) => ['potions', index]),
    ...Object.keys(run.consumables || {}).map(id => ['consumables', id]),
    ...(run.sideboard || []).map(card => [arts.has(card.cardId) ? 'weaponArts' : 'combatCards', card.instanceId]),
  ];
  return entries.map(([kind, identity]) => gameProfileShopSalePlan(registries, run, shopId, kind, identity)).filter(plan => plan.def);
}
export function commitGameProfileShopSale(registries, run, shopId, quote) {
  if (quote.batch === true) return commitCardGroupSale(registries, run, shopId, quote);
  const plan = gameProfileShopSalePlan(registries, run, shopId, quote.kind, quote.identity);
  if (!plan.ok) throw new Error(plan.reason);
  if (quote.shopId !== shopId || quote.price !== plan.price || quote.revision !== plan.revision || quote.signature !== plan.signature) throw new Error('This sale changed. Inspect the item again.');
  const stock = VendorSaleStock(run, shopId), draft = withMerchant(run, stock);
  if (plan.kind === 'weapons') {
    const receipt = commitArmamentSale(registries, draft, armamentSalePlan(registries, draft, plan.identity));
    draft.cinders -= receipt.received;
    draft.sideboard = draft.sideboard.filter(card => ownerItemRef(card) !== `armament/${plan.identity}`);
  } else if (plan.kind === 'armor') {
    const itemRef = pieceItemRef(plan.def);
    draft.loadout.boughtArmour = draft.loadout.boughtArmour.filter(row => `${row.classId}:${row.id}` !== plan.identity);
    draft.deck = draft.deck.filter(card => ownerItemRef(card) !== itemRef);
    draft.sideboard = draft.sideboard.filter(card => ownerItemRef(card) !== itemRef);
    spendClassRewardItem(draft, 'armory', itemRef, 'sold');
  } else if (plan.kind === 'relics') {
    removeOwnedRelic(draft, plan.identity, { reason: 'sold' }); syncFlaskGrowth(registries, draft);
    reconcileRunLoadoutHp(registries, draft); // a sold maxMana1 relic lowers the pools now
  } else if (plan.kind === 'potions') draft.flasks.splice(plan.identity, 1);
  else if (plan.kind === 'consumables') {
    commitConsumableSale(registries, draft, consumableSalePlan(registries, draft, plan.identity));
    draft.cinders -= plan.price;
  } else {
    draft.sideboard = draft.sideboard.filter(card => card.instanceId !== plan.identity);
    spendClassRewardItem(draft, 'cards', plan.identity, 'sold');
  }
  settleSale(run, draft, stock, shopId, plan);
  return { kind: plan.kind, identity: plan.identity, received: plan.price };
}
// Pay the cinders, bump the trading stock's revision and write the draft back onto the live run.
function settleSale(run, draft, stock, shopId, plan) {
  // Preserve the unrelated legacy merchant and all bound upgrade records.
  if (Object.hasOwn(run, 'shopStock')) draft.shopStock = structuredClone(run.shopStock);
  else delete draft.shopStock;
  draft.cinders += plan.price;
  if (stock !== run.shopStock) draft.gameProfileRewardOffers[`shop:${shopId}`].tradeRevision = plan.revision + 1;
  // The open visit keeps its own stock object (a Blacksmith screen holds it), so a sale never orphans it.
  const liveStock = run.shopStock;
  syncZones(draft); Object.assign(run, draft);
  if (liveStock) {
    run.shopStock = liveStock;
    if (stock === liveStock) liveStock.tradeRevision = plan.revision + 1;
  }
}

// Sale groups (owner, 2026-11-21): loose identical cards in the library share one Sell row with a quantity stepper.
// Two copies group only when everything but their per-copy identity matches, so a ranked, upgraded or modded copy
// keeps its own row. Equipment, relics, flasks, consumables and refused card sales keep their single-item plans.
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
function cardSaleGroupKey(plan, ref)
{
  // Per-copy identity and reward receipts do not alter the card. Every other field, including unknown future
  // mechanics or provenance, keeps copies apart.
  const { instanceId, rewardReceiptId, ...variant } = ref;
  Object.assign(variant, {
    upgraded: upgradeStepsOf(ref).length > 0,
    upgradeSteps: upgradeStepsOf(ref),
    // A visible rank shows a badge and raises the price (rankedCardPrice.js), so rank 1 is not the same as no rank.
    rank: VisibleCardRank(ref),
    mods: ref.mods || [],
    abilityRank: ref.abilityRank || 0,
    smithingLevel: ref.smithingLevel || 0,
    playsEver: ref.playsEver || 0,
  });
  return JSON.stringify([plan.kind, plan.price, canonical(variant)]);
}
function cardSaleGroups(run, plans)
{
  const groups = new Map();
  for (const plan of plans)
  {
    if (!CARD_SALE_KINDS.has(plan.kind) || !plan.ok) continue;
    const copies = run.sideboard.filter(card => card.instanceId === plan.identity);
    // Corrupt duplicate instance ids must never turn one quote into two sales.
    if (copies.length !== 1 || run.deck?.some(card => card.instanceId === plan.identity)) continue;
    const key = cardSaleGroupKey(plan, copies[0]);
    if (!groups.has(key)) groups.set(key, { groupKey: key, ref: copies[0], plans: [] });
    groups.get(key).plans.push(plan);
  }
  return groups;
}
function quoteCardGroup(run, shopId, group, quantity, identities = null)
{
  const members = group?.plans || [], first = members[0];
  const ids = identities || members.slice(0, quantity).map(plan => plan.identity);
  const selected = ids.map(id => members.find(plan => plan.identity === id));
  let reason = '';
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > members.length) reason = 'Choose a whole quantity between 1 and the available copies.';
  else if (ids.length !== quantity || new Set(ids).size !== quantity || selected.some(plan => !plan)) reason = 'This sale changed. Inspect the cards again.';
  const price = selected.reduce((sum, plan) => sum + (plan?.price || 0), 0);
  if (!reason && (!Number.isSafeInteger(price) || !Number.isSafeInteger(run.cinders) || !Number.isSafeInteger(run.cinders + price))) reason = 'Cinder balance is invalid.';
  if (!first) reason = 'These cards are no longer available to sell.';
  return { ...first, ok: !reason, reason, shopId, batch: true, groupKey: group?.groupKey, ref: group?.ref,
    identity: ids[0], identities: ids, quantity, available: members.length, unitPrice: first?.price || 0, price,
    signature: JSON.stringify(selected.map(plan => [plan?.identity, plan?.signature])) };
}
/** Every Sell row: identical loose cards as one group quoted at quantity 1, every other sale as its single plan. */
export function gameProfileShopSaleGroups(registries, run, shopId)
{
  const plans = gameProfileShopSalePlans(registries, run, shopId);
  const groups = cardSaleGroups(run, plans), emitted = new Set();
  return plans.flatMap(plan =>
  {
    const group = [...groups.values()].find(row => row.plans.includes(plan));
    if (!group) return [plan];
    if (emitted.has(group.groupKey)) return [];
    emitted.add(group.groupKey);
    return [quoteCardGroup(run, shopId, group, 1)];
  });
}
/** Quote `quantity` copies from a current sale group without changing the run. */
export function gameProfileShopCardSalePlan(registries, run, shopId, groupKey, quantity = 1)
{
  const groups = cardSaleGroups(run, gameProfileShopSalePlans(registries, run, shopId));
  return quoteCardGroup(run, shopId, groups.get(groupKey), quantity);
}
function commitCardGroupSale(registries, run, shopId, quote)
{
  if (!Array.isArray(quote.identities)) throw new Error('This sale changed. Inspect the cards again.');
  const groups = cardSaleGroups(run, gameProfileShopSalePlans(registries, run, shopId));
  const plan = quoteCardGroup(run, shopId, groups.get(quote.groupKey), quote.quantity, quote.identities);
  if (!plan.ok) throw new Error(plan.reason);
  if (quote.shopId !== shopId || quote.kind !== plan.kind || quote.price !== plan.price || quote.revision !== plan.revision || quote.signature !== plan.signature) throw new Error('This sale changed. Inspect the cards again.');
  const stock = VendorSaleStock(run, shopId), draft = withMerchant(run, stock), sold = new Set(plan.identities);
  draft.sideboard = draft.sideboard.filter(card => !sold.has(card.instanceId));
  for (const id of sold) spendClassRewardItem(draft, 'cards', id, 'sold');
  settleSale(run, draft, stock, shopId, plan);
  return { kind: plan.kind, identity: plan.identity, identities: plan.identities, quantity: plan.quantity, received: plan.price };
}
