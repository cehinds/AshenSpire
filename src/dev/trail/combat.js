import { serializeCombatSnapshot, restoreCombatSnapshot } from '../../engine/combatSnapshot.js';
import { createRng } from '../../model/rng.js';
import { drawCards } from '../../engine/actions.js';
import { ArtForRoad } from './art.js';
import { RoadSeed } from './rewards.js';

function overlay(base, list)
{
    const entries = new Map(list.map(def => [def.id, def]));
    return {
        ...base,
        get: id => entries.get(id) ?? base.get(id),
        has: id => entries.has(id) || base.has(id),
        all: () => [...base.all().filter(row => !entries.has(row.id)), ...entries.values()],
        ids: () => [...new Set([...base.ids(), ...entries.keys()])],
        isOperational: id => entries.has(id) || (base.isOperational ? base.isOperational(id) : base.has(id)),
    };
}

export function RoadRegistry(base, data, state)
{
    const { rules } = data;
    const cards = data.cards.map(card =>
    {
        const template = base.cards.get(rules.templates[card.type]);
        return { ...template, ...card, staminaCost: card.cost, flavor: rules.title };
    });
    if (state.upgrade)
    {
        const row = structuredClone(base.cards.get(state.upgrade));
        row.effects[0].amount += rules.refineBonus;
        cards.push(row);
    }
    const enemies = Object.entries(data.enemies).map(([id, spec]) =>
    {
        const def = structuredClone(base.enemies.get(spec.artId ?? id));
        for (const [key, move] of Object.entries(def.moves))
        {
            Object.assign(move, { enemyId: id }, spec.moves[key]);
            if (move.damage === null) delete move.damage;
        }
        return { ...def, id, firstMove: spec.lead, name: spec.name, hp: [spec.hp, spec.hp] };
    });
    return { ...base, roadArt: ArtForRoad(data), cards: overlay(base.cards, cards), enemies: overlay(base.enemies, enemies) };
}

export function PrepareRoadFight(data, state, run, registries, save, saved)
{
    const { rules } = data;
    const stop = data.route.find(row => row.id === state.visit);
    const encounter = {
        id: rules.prefix + stop.id, pool: stop.tier, enemies: stop.foes,
        name: stop.name, rows: stop.foes.map(() => null),
    };
    const rng = createRng(RoadSeed(data, state, stop.id), saved?.counters);
    const deck = [...rules.openingDeck, ...state.extra].map((cardId, index) =>
        ({ instanceId: rules.prefix + index, cardId, upgraded: false }));
    Object.assign(run, { hp: state.hp, maxHp: state.max, cinders: state.coins, deck });
    const prebuilt = saved ? restoreCombatSnapshot({
        registries, rng, snapshot: { ...saved.snapshot, gameProfile: run.gameProfile },
        expectedGameProfile: run.gameProfile,
    }) : null;
    function mount(combat)
    {
        if (!saved)
        {
            for (const [index, enemy] of combat.enemies.entries())
            {
                const info = data.enemies[enemy.enemyId];
                if (info) enemy.hp = enemy.maxHp = stop.health?.[index] ?? info.hp;
            }
            const effects = data.gear.find(row => row.id === state.worn)?.bonus;
            if (effects?.block) combat.player.block += effects.block;
            if (effects?.heal) combat.player.hp = Math.min(combat.player.maxHp, combat.player.hp + effects.heal);
            if (effects?.draw)
            {
                combat.handMax += effects.draw;
                drawCards(combat, effects.draw);
            }
        }
        combat.beforeCombatCommit = candidate =>
        {
            const snapshot = serializeCombatSnapshot(candidate);
            delete snapshot.gameProfile;
            save({ snapshot, counters: candidate.rng.getCounters(), visit: stop.id });
            return { ok: true };
        };
    }
    const appearance = Object.fromEntries(stop.foes.map(id => [id, data.enemies[id].artId || id]));
    return { encounter, rng, prebuilt, mount, appearance };
}
