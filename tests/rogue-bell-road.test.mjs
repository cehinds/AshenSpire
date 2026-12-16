import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rogueTrail as data } from '../src/content/generated/rogueTrail.js';
import { OpenRoad, AvailableStops, RoadDecision, SettleRoad, RoadLoot } from '../src/dev/trail/rewards.js';
import { RoadMap } from '../src/dev/trail/map.js';
import { ArtForRoad } from '../src/dev/trail/art.js';
import { seedToString, sweepSeed } from '../src/model/rng.js';

const enter = (state, id) => RoadDecision(data, state, 'enter', id);
const node = id => data.route.find(row => row.id === id);
const win = (state, id) => SettleRoad(data, enter(state, id), id, node(id).foes, state.hp);
const leave = state => RoadDecision(data, state, 'leave');

test('the original map exposes only reachable pilot stops and restores the saved route and camera', () =>
{
    const start = OpenRoad(data);
    const entrance = RoadMap(data, start, 'The Pale Marches');
    assert.equal(entrance.theme, 'bell-road');
    assert.match(entrance.title, /pale marches/i);
    assert.deepEqual(entrance.reachable, ['Gate']);
    assert.equal(entrance.graph.floors, 5);
    assert.equal(entrance.graph.nodes.Hearth.type, 'shrine');
    assert.deepEqual(entrance.graph.bossIds, ['Bell']);
    const state = leave(win(start, 'Gate'));
    const fork = RoadMap(data, state);
    assert.deepEqual(fork.reachable, ['Marsh', 'Light']);
    assert.deepEqual(fork.graph.nodes.Gate.next, fork.reachable);
    assert.equal(fork.graph.nodes.Marsh.floor, fork.graph.nodes.Light.floor);
    assert.notEqual(fork.graph.nodes.Marsh.col, fork.graph.nodes.Light.col);
    const camera = { zoom: 1.2, x: 80, y: 90 };
    fork.onViewStateChange(camera);
    const restored = RoadMap(data, JSON.parse(JSON.stringify(state)));
    assert.deepEqual(restored.viewState, camera);
    assert.deepEqual(restored.path, ['Gate']);
    assert.equal(restored.current, 'Gate');
});

test('both forks lead to a rest, guaranteed growth and a boss with no repeat settlement', () =>
{
    for (const branch of ['Marsh', 'Light'])
    {
        for (const next of ['Bridge', 'Mire'])
        {
            const start = OpenRoad(data);
            assert.deepEqual(AvailableStops(data, start), ['Gate']);
            assert.equal(enter(start, 'Bell'), start);
            const gate = win(start, 'Gate');
            assert.deepEqual(gate.pending, { node:'Gate', xp:10, coins:27 });
            assert.equal(SettleRoad(data, gate, 'Gate', ['wanderingSoldier'], 1), gate);
            const first = win(leave(gate), branch);
            assert.equal(leave(first), first);
            const grown = RoadDecision(data, first, 'level', 'core.hitAndRun');
            assert.equal(grown.rank, 1);
            const rest = enter(leave(grown), 'Hearth');
            const upgraded = RoadDecision(data, rest, 'refine', 'core.defend');
            assert.equal(upgraded.coins, rest.coins - data.rules.shopCost);
            assert.equal(RoadDecision(data, upgraded, 'refine', 'core.strike'), upgraded);
            const elite = win(leave(upgraded), next);
            const boss = win(leave(elite), 'Bell');
            assert.equal(boss.pending.gear, 'bronze');
            assert.equal(boss.receipts.length, 4);
            assert.equal(boss.path.length, 5);
        }
    }
});

test('saved optional card is not forced or duplicated, equipment has one slot', () =>
{
    const earned = win(leave(win(OpenRoad(data),'Gate')), 'Marsh');
    const saved = JSON.parse(JSON.stringify(earned));
    assert.deepEqual(saved.reserve, ['trail.snap']);
    assert.equal(saved.extra.length, 0);
    assert.equal(saved.pending.source, 'blightHound');
    const moved = RoadDecision(data, saved, 'take', 'trail.snap');
    assert.equal(RoadDecision(data, moved, 'take', 'trail.snap'), moved);
    assert.deepEqual(moved.extra, ['trail.snap']);
    const worn = RoadDecision(data, moved, 'wear', 'reed');
    assert.equal(worn.worn, 'reed');
    assert.equal(RoadDecision(data, worn, 'wear', null).worn, null);
    assert.equal(RoadDecision(data, worn, 'wear', 'bronze'), worn);
    assert.deepEqual(data.gear.map(g => Object.keys(g.bonus).length), [1,2,3]);
});

test('one roll per category for 10,000 seeds in each tier, including duplicate and escaped actors', () =>
{
    for (const id of ['Marsh','Bridge','Bell'])
    {
        const room = node(id);
        const odds = data.tiers[room.tier];
        let cards = 0, gear = 0, both = 0;
        for (let n = 0; n < 10000; n++)
        {
            const state = OpenRoad(data,seedToString(sweepSeed(n)));
            const row = RoadLoot(data,state,room,room.foes);
            if (row.card) cards++;
            if (row.gear) gear++;
            if (row.card && row.gear) both++;
            if (n >= 200) continue;
            const first = room.foes[0];
            const solo = RoadLoot(data, state, room, [first]);
            const many = RoadLoot(data, state, room, [first,first,'summon']);
            assert.deepEqual(solo, many);
            if (solo.source) assert.equal(solo.source,first);
            assert.equal(Boolean(solo.card), Boolean(row.card));
            assert.equal(solo.gear,row.gear);
            const off = RoadLoot(data,state,room,room.foes,{gear:false,cards:false});
            assert.equal(off.gear,undefined);
            assert.equal(off.card,undefined);
        }
        console.log(room.tier, { cards, gear, both });
        assert.ok(Math.abs(cards / 100 - odds.card) < 1.5);
        assert.ok(Math.abs(gear / 100 - odds.gear) < 1.5);
    }
});

test('Score pilot art has six distinct recipes, verified alpha PNGs and two once-per-turn Skills', () =>
{
    const art = ArtForRoad(data);
    const codes = new Set();
    for (const card of data.cards)
    {
        const entry = art(card).componentArt;
        assert.equal(art({...card,upgraded:true}).componentArt,entry);
        assert.ok(entry.sprites.length >= 3);
        codes.add(entry.code);
    }
    assert.equal(codes.size,6);
    assert.equal(art({id:'unrelated'}),null);
    const powers = data.cards.filter(def => def.tags?.includes('trait:power'));
    assert.equal(powers.length,2);
    for (const def of powers)
    {
        assert.equal(def.type,'skill');
        assert.equal(def.powerDuration,'fight');
        assert.equal(def.triggers[0].limitPerTurn,1);
    }
    assert.equal(Object.keys(data.art.catalog).length,27);
    for (const row of Object.values(data.art.catalog))
    {
        const bytes = readFileSync(row.path);
        assert.equal(bytes.toString('ascii',1,4),'PNG');
        assert.equal(bytes[25],6);
        assert.ok(bytes.readUInt32BE(16) >= 400 && bytes.readUInt32BE(20) >= 400);
    }
});
