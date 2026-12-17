import { createRng, seedFromString } from '../../model/rng.js';
import trailConfig from './trailConfig.json' with { type: 'json' };

const { actions } = trailConfig;

export function OpenRoad({ rules }, seed = rules.seed)
{
    return {
        seed, path: [], receipts: [], extra: [], reserve: [], gear: [],
        worn: null, xp: 0, rank: 0, coins: 0, hp: rules.maxHp, max: rules.maxHp,
        pending: null, visit: null, upgrade: null,
    };
}

export function AvailableStops(data, state)
{
    if (state.pending || state.visit) return [];
    const last = data.route.find(node => node.id === state.path.at(-1));
    return last ? last.to : [data.rules.opening];
}

export function RoadSeed(data, state, id)
{
    return (seedFromString(state.seed) + data.route.findIndex(node => node.id === id)) >>> 0;
}

// Both rolls belong to the stop. Extra actors never consume a reward roll.
export function RoadLoot(data, state, node, defeated, { cards = true, gear = true } = {})
{
    const { rules } = data;
    const row = data.tiers[node.tier];
    const rng = createRng(RoadSeed(data, state, node.id));
    const gearHit = rng.chance(rules.rollStream, row.gear);
    const cardHit = rng.chance(rules.rollStream, row.card);
    const grant = { node: node.id, coins: rng.int(rules.rollStream, ...row.cinders), xp: row.xp };
    const choose = pool => pool.length ? rng.pick(rules.rollStream, pool) : null;
    if (gear && gearHit)
    {
        const pool = data.gear.filter(item => item.tier === node.tier && !state.gear.includes(item.id));
        grant.gear = choose(pool)?.id;
        if (!grant.gear) grant.coins += rules.fallback;
    }
    if (cards && cardHit)
    {
        const sources = [...new Set(node.foes)].filter(id => defeated.includes(id));
        const eligible = sources.filter(id => data.cards.some(card =>
            card.id === data.enemies[id].reward && card.class === rules.hero &&
            !state.extra.includes(card.id) && !state.reserve.includes(card.id)));
        grant.source = choose(eligible);
        if (grant.source) grant.card = data.enemies[grant.source].reward;
        else grant.coins += rules.fallback;
    }
    return grant;
}

export function SettleRoad(data, state, id, defeated, hp)
{
    if (state.visit !== id || state.path.includes(id)) return state;
    const node = data.route.find(row => row.id === id);
    const grant = RoadLoot(data, state, node, defeated);
    const next = structuredClone(state);
    next.visit = null;
    next.pending = grant;
    next.path.push(id);
    next.receipts.push(grant);
    next.coins += grant.coins;
    next.xp += grant.xp;
    next.hp = Math.min(next.max, hp);
    if (grant.gear) next.gear.push(grant.gear);
    if (grant.card) next.reserve.push(grant.card);
    return next;
}

export function RoadDecision(data, current, action, id)
{
    const state = structuredClone(current);
    const { rules, route } = data;
    const due = state.xp >= rules.thresholds[state.rank];
    const camp = route.find(row => row.id === state.visit && !row.foes.length);
    switch (action)
    {
        case actions.enter:
            if (!AvailableStops(data, state).includes(id)) return current;
            state.visit = id;
            break;
        case actions.take:
            if (!state.reserve.includes(id)) return current;
            state.reserve.splice(state.reserve.indexOf(id), 1);
            state.extra.push(id);
            break;
        case actions.wear:
            if (id && !state.gear.includes(id)) return current;
            state.worn = id;
            break;
        case actions.level:
            if (!due || !rules.choices.includes(id) || state.extra.includes(id)) return current;
            state.rank++;
            state.extra.push(id);
            state.max += rules.growth;
            state.hp += rules.growth;
            break;
        case actions.refine:
            if (!camp || state.upgrade || state.coins < rules.shopCost || !rules.refine.includes(id)) return current;
            state.upgrade = id;
            state.coins -= rules.shopCost;
            break;
        case actions.leave:
            if (due) return current;
            if (camp)
            {
                state.hp = Math.min(state.max, state.hp + rules.campHeal);
                state.path.push(camp.id);
                state.visit = null;
            }
            state.pending = null;
            break;
        default:
            return current;
    }
    return state;
}
