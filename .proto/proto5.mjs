const root = new URL('../', import.meta.url).href;
const t0 = Date.now();
const { contentBundle } = await import(root + 'src/content/index.js');
const { createRegistries } = await import(root + 'src/model/registries.js');
const { createRunState } = await import(root + 'src/model/state.js');
const { applyGameProfileToContent, resolveGameProfile } = await import(root + 'src/model/gameProfile.js');
const { gameProfileRewardOffers, gameProfileShopStock } = await import(root + 'src/model/gameProfileRewards.js');
const { createRng } = await import(root + 'src/model/rng.js');
const fs = await import('node:fs');
const t1 = Date.now();
const profile = resolveGameProfile('core');
const registries = createRegistries(applyGameProfileToContent(contentBundle, profile));
const t2 = Date.now();
const rules = JSON.parse(fs.readFileSync('games/ashenspire/packs/core/rewards.json', 'utf8'));
let bad = 0, n = 0;
for (const classId of ['reaver', 'rogue', 'starseer', 'herald']) for (let seed = 1; seed <= 10; seed++) {
  const run = createRunState({ seed, classId, registries, gameProfile: profile, profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['r1', 'r2', 'r3'] } } } });
  for (const pool of ['normal', 'elite', 'boss']) {
    const offer = gameProfileRewardOffers(registries, run, createRng(seed), { offerId: `chk:${pool}`, source: 'combat', pool });
    for (const o of offer.options.filter(o => o.kind === 'combatCards')) { n++; if (!rules.classPools.cardLists[classId].includes(o.id)) { bad++; console.log('bad', classId, seed, pool, o.id); } }
  }
  const stock = gameProfileShopStock(registries, run, createRng(seed), { shopId: '1:shop1' });
  for (const o of stock.options.filter(o => o.kind === 'combatCards')) { n++; if (!rules.classPools.cardLists[classId].includes(o.id)) { bad++; console.log('badshop', classId, seed, o.id); } }
}
console.log({ n, bad, import: t1 - t0, reg: t2 - t1, loop: Date.now() - t2 });
