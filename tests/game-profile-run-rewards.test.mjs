import assert from 'node:assert/strict';
import {test} from 'node:test';
import {contentBundle} from '../src/content/index.js';
import {createRegistries} from '../src/model/registries.js';
import {resolveGameProfile,applyGameProfileToContent,bindGameProfileRegistries,gameContent} from '../src/model/gameProfile.js';
import {ConfiguredTraderCategories} from '../src/model/gameProfileShopKind.js';
import { ShelfStockCounts } from '../src/model/vendorStockRange.js';
import {createRunState} from '../src/model/state.js';
import {createRng} from '../src/engine/rng.js';
import {gameProfileRewardOffers,claimGameProfileReward,gameProfileShopStock,gameProfileShopPurchasePlan,purchaseGameProfileShopOffer} from '../src/model/gameProfileRewards.js';
import { missingBasicStances } from '../src/model/stanceCoverage.js';
const p=resolveGameProfile('core'),reg=bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle,p)),p);
const fresh=()=>createRunState({seed:1,classId:'reaver',registries:reg});
test('mixed reward is stable across reload, choose one once, card acquisition does not edit deck',()=>{
 const run=fresh(),rng=createRng(19),deck=structuredClone(run.deck);
 const offer=gameProfileRewardOffers(reg,run,rng,{offerId:'level1',source:'level'});
 assert.equal(offer.options.length,3);assert.ok(offer.options.every(row=>row.kind==='combatCards'));
 const restored=structuredClone(run),counts=rng.getCounters();
 assert.deepEqual(gameProfileRewardOffers(reg,restored,rng,{offerId:'level1',source:'level'}),offer);assert.deepEqual(rng.getCounters(),counts);
 claimGameProfileReward(reg,run,'level1',0);assert.deepEqual(run.deck,deck);assert.equal(run.sideboard.length,1);
 assert.throws(()=>claimGameProfileReward(reg,run,'level1',1),/claimed/);
});
test('combat doors offer only cards and weapon arts (owner 2026-11-14; the old 70/20/10 mix is pinned by core-reward-mix legacy fixtures); the owned weapon art is never offered; weapon arts are the learnable arts of carried weapons (2026-11-05)',()=>{
 const categories=new Set();for(let seed=0;seed<300;seed++){
  // The Reaver's greatsword art is granted (in the deck), so it is never offered; the class special is not a weapon art at all.
  const run=fresh();const o=gameProfileRewardOffers(reg,run,createRng(seed),{offerId:'fight'});assert.ok(o.options.length>=3&&o.options.length<=5,`combat door size ${o.options.length}`);o.options.forEach(row=>{if(row.kind==='relics'){assert.equal(row.id,'brimmingGourd');categories.add('potions');}else categories.add(row.kind);
   if(row.kind==='weaponArts')assert.ok(!['greatswordSunderingHew','core.reaverSpecial'].includes(row.id),row.id);});
 }
 assert.deepEqual([...categories].sort(),['combatCards','weaponArts'].sort());
 const profile=resolveGameProfile({formatVersion:1,core:'ashen.core@2.0.0',modules:{rewards:{offerCount:2,takeCount:1}}});
 const r=bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle,profile)),profile),run=createRunState({seed:1,classId:'reaver',registries:r});
 assert.equal(gameProfileRewardOffers(r,run,createRng(2),{offerId:'fight'}).options.length,2);
});
test('shop stock persists and failed purchases do not debit or grant',()=>{
 const run=fresh(),stock=gameProfileShopStock(reg,run,createRng(12),{shopId:'act1'});assert.equal(stock.price,10);
 // Traders vary (playtest 2026-11-17 item 42): this node's own shelves, always armaments, cards and relics; each shelf
 // holds its own count from the configured range (owner 2026-11-20, vendorStockRange.js).
 // Card removal (owner 2026-11-28) takes one dock place and rides beside the merchandise.
 const shelves=ConfiguredTraderCategories(run,'act1',gameContent(run,'rewards').categories,{removalShelf:true});
 for(const kind of ['weapons','combatCards','relics'])assert.ok(shelves.includes(kind),kind);
 const merchandise=stock.options.filter(row=>row.kind!=='cardRemovals');
 const counts=Object.groupBy(merchandise,row=>row.kind);
 assert.deepEqual(Object.keys(counts).sort(),[...shelves].sort());
 const perShelf=ShelfStockCounts(run,'act1',shelves,gameContent(run,'shops').itemsPerCategory);
 for(const kind of shelves.filter(kind=>kind!=='weaponArts')){assert.equal(counts[kind].length,perShelf[kind],kind);assert.ok(perShelf[kind]>=2&&perShelf[kind]<=4,kind);}
 assert.equal(merchandise.length,shelves.reduce((sum,kind)=>sum+counts[kind].length,0));
 if(shelves.includes('weaponArts'))assert.equal(counts.weaponArts.length,1,'the greatsword has two learnable arts and its default is granted; one costs mana a Reaver cannot pay, so playableOnly drops it (owner 2026-11-14)');
 const counters=createRng(71);const beforeCounters=counters.getCounters();
 assert.deepEqual(gameProfileShopStock(reg,structuredClone(run),counters,{shopId:'act1'}),stock);assert.deepEqual(counters.getCounters(),beforeCounters);
 run.cinders=0;const before=JSON.stringify(run);assert.throws(()=>purchaseGameProfileShopOffer(reg,run,'act1',0),/Insufficient/);assert.equal(JSON.stringify(run),before);
 // Each Core offer carries its own price (rolled once, saved with the stock); the flat price stays as the old-save fallback.
 assert.ok(stock.options.every(row=>Number.isSafeInteger(row.price)&&row.price>10));
 run.cinders=100000;const quote=gameProfileShopPurchasePlan(reg,run,'act1',0);
 const bought=purchaseGameProfileShopOffer(reg,run,'act1',0,null,quote);assert.equal(run.cinders,100000-stock.options[0].price);
 assert.equal(bought.replacement?.kind,stock.options[0].kind);
 assert.throws(()=>purchaseGameProfileShopOffer(reg,run,'act1',0,null,quote),/changed/);assert.equal(run.cinders,100000-stock.options[0].price);
});

test('owned basic cards are never offered; most card offers are rank 1+ (owner 2026-10-17)',()=>{
 const rules=p.content.rewards.eligibility.combatCards;
 const rankOf=id=>{const card=p.content.cards.find(c=>c.id===id);return Number.isSafeInteger(card.rank)?card.rank:rules.rankOfRarity[card.rarity]??1;};
 let total=0,low=0;
 for(let seed=0;seed<120;seed++){
  const run=fresh(),owned=new Set(run.deck.map(c=>c.cardId));
  const o=gameProfileRewardOffers(reg,run,createRng(seed),{offerId:`level${seed}`,source:'level'});
  // The reserved missing-stance slot(s) are deliberately basic/cantrip (owner 2026-10-19; stanceCoverage tests own that); the 0.25 cap measures the ordinary draws.
  const reserved=missingBasicStances(run,reg).length?Math.min(rules.stanceCoverage?.reservedSlots??0,o.options.length):0;
  for(const row of o.options.slice(reserved)){
   total++;
   if(rankOf(row.id)<rules.minRank){low++;assert.ok(!owned.has(row.id),`seed ${seed}: owned basic ${row.id} offered`);}
  }
 }
 assert.ok(total>0);
 assert.ok(low/total<0.25,`rank-0 share ${low}/${total} should be small`);
});
