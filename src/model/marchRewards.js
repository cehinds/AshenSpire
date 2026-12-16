import { rogueTrail as road } from './effectConfig.js';
import { gameProfileRewardPools } from './gameProfileRewards.js';
import { gameContent } from './gameProfile.js';

import { xpToNext } from './levelup.js';
import rewardKeys from './marchRewards.json' with { type: 'json' };

// Scale the Road's first milestone to the Core level curve. Keep larger native awards.
export function MarchXp(registries, pool, earned)
{
    const tier = road.tiers[pool] || road.tiers[road.rules.common];
    return Math.max(earned, Math.ceil(xpToNext(registries, 1) * tier.xp / road.rules.thresholds[0]));
}

// Resolve only surviving eligibility at the victory boundary. The normal
// reward transaction owns claims, the library, deck limits and equipment.
export function MarchOffer(registries, run, rng, encounter, enemies)
{
    const { campaign, rules, tiers, enemyDrops } = road;
    const tier = Object.hasOwn(tiers, encounter.pool) ? encounter.pool : rules.common;
    const odds = tiers[tier];
    const id = [run.actNumber, run.mapNodeId, rewardKeys.source].join(rewardKeys.keySeparator);
    const receipts = run.gameProfileRewardOffers ||= {};
    if (receipts[id]) return receipts[id];
    const options = [];
    const stream = rules.rollStream;
    const gearHit = rng.chance(stream, odds.gear);
    const cardHit = rng.chance(stream, odds.card);
    const eligible = gameProfileRewardPools(registries, run);
    const choose = rows => rows.length ? rng.pick(stream, rows) : null;
    if (gearHit)
    {
        const catalog = gameContent(run, rewardKeys.gearContentKey) || [];
        const candidates = [];
        for (const kind of rewardKeys.gearKinds)
        {
            for (const item of eligible[kind])
            {
                const key = kind === rewardKeys.armorKind
                    ? registries.equipment.armour.find(row => row.classId === run.class && row.id === item)?.gearId || item
                    : item;
                const def = catalog.find(row => (row.source?.id || row.id) === key &&
                    (row.kind === rewardKeys.armorKind) === (kind === rewardKeys.armorKind));
                if (def) candidates.push({ kind, id: item, rarity: def.rarity });
            }
        }
        const preferred = candidates.filter(row => row.rarity === campaign.rolls[tier]);
        const piece = choose(preferred.length ? preferred : candidates);
        if (piece) options.push({ kind: piece.kind, id: piece.id });
    }
    let sourceEnemy;
    if (cardHit)
    {
        const defeated = new Set(enemies.filter(enemy => enemy.hp <= 0 && !enemy.escaped && !enemy.summoned)
            .map(enemy => enemy.enemyId));
        const sources = [...new Set(encounter.enemies)].filter(key => defeated.has(key));
        const candidates = sources.map(key => ({
            key, card: enemyDrops[key]?.find(card => eligible.combatCards.includes(card)),
        })).filter(entry => entry.card);
        const learned = choose(candidates);
        if (learned)
        {
            sourceEnemy = learned.key;
            options.push({ kind: rewardKeys.combatCardsKind, id: learned.card });
        }
    }
    const missed = Number(gearHit && !options.some(row => row.kind !== rewardKeys.combatCardsKind)) +
        Number(cardHit && !sourceEnemy);
    const receipt = { id, source: rewardKeys.source, options, takeCount: options.length, taken: [], claimed: null,
        sourceEnemy, fallback: missed * rules.fallback };
    receipts[id] = receipt;
    return receipt;
}
