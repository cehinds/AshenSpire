const root = new URL('../', import.meta.url).href;
const { contentBundle } = await import(root + 'src/content/index.js');
const { createRegistries } = await import(root + 'src/model/registries.js');
const { applyGameProfileToContent, resolveGameProfile } = await import(root + 'src/model/gameProfile.js');
const { buildGameProfileActMap } = await import(root + 'src/engine/actmap.js');
const { createRng } = await import(root + 'src/model/rng.js');
const fs = await import('node:fs');
const t0 = Date.now();
const profile = resolveGameProfile('core');
const registries = { ...createRegistries(applyGameProfileToContent(contentBundle, profile)), gameProfile: profile };
const routes = JSON.parse(fs.readFileSync('games/ashenspire/packs/core/routes.json', 'utf8'));
const seats = ['weald', 'marches', 'reach'];
const t1 = Date.now();
for (let tier = 1; tier <= 3; tier++) {
  const counts = {};
  let restIssues = 0, shopIssues = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const graph = buildGameProfileActMap(registries, createRng(seed), seats[tier - 1], tier);
    const nodes = Object.values(graph.nodes);
    const restDepths = [...new Set(nodes.filter(n => n.actualType === 'rest').map(n => n.floor))].sort((a, b) => a - b);
    if (seed <= 3) console.log(tier, seed, 'rests', restDepths.join(','), 'branches', graph.bossIds.length);
    for (const d of restDepths) if (nodes.some(n => n.floor === d && n.actualType !== 'rest')) restIssues++;
    for (let k = 0; k < graph.bossIds.length; k++) if (!nodes.some(n => n.branch === k && n.actualType === 'shop')) shopIssues++;
    for (const n of nodes) { const g = Number(n.id.split('_')[1]); const left = graph.nodes[`n${n.floor}_${g - 1}`]; if (n.floor > 1 && !['rest', 'boss', 'elite'].includes(n.actualType) && !(left && left.branch === n.branch && left.actualType !== 'rest')) counts[n.actualType] = (counts[n.actualType] || 0) + 1; } for (let k = 0; k < graph.bossIds.length; k++) { const measuredShop = nodes.some(n => n.branch === k && n.actualType === 'shop' && n.floor > 1 && !(graph.nodes[`n${n.floor}_${Number(n.id.split('_')[1]) - 1}`]?.branch === k && graph.nodes[`n${n.floor}_${Number(n.id.split('_')[1]) - 1}`]?.actualType !== 'rest')); if (measuredShop) counts.shop--; }
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(tier, restIssues, shopIssues, Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, (v / total).toFixed(3)])));
}
const wt = routes.typeWeights, tot = Object.values(wt).reduce((a, b) => a + b, 0);
console.log(Object.fromEntries(Object.entries(wt).map(([k, v]) => [k, (v / tot).toFixed(3)])), Date.now() - t1, t1 - t0);


