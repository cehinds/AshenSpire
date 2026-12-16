import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rogueTrail as data } from '../src/content/generated/rogueTrail.js';
import {
    AvailableStops,
    OpenRoad,
    RoadDecision,
    RoadLoot,
    SettleRoad,
} from '../src/dev/trail/rewards.js';
import { RoadMap } from '../src/dev/trail/map.js';
import { ArtForRoad } from '../src/dev/trail/art.js';
import { seedToString, sweepSeed } from '../src/model/rng.js';
import fixture from './fixtures/rogue-bell-road.json' with { type: 'json' };

const { actions } = fixture;

const enter = (state, id) => RoadDecision(
    data,
    state,
    actions.enter,
    id,
);
const node = id => data.route.find(row => row.id === id);
const win = (state, id) => SettleRoad(
    data,
    enter(state, id),
    id,
    node(id).foes,
    state.hp,
);
const leave = state => RoadDecision(
    data,
    state,
    actions.leave,
);

test(fixture.tests.map, () =>
{
    const { map } = fixture;
    const start = OpenRoad(data);
    const entrance = RoadMap(data, start, map.regionTitle);

    assert.equal(entrance.theme, map.theme);
    assert.match(entrance.title, /pale marches/i);
    assert.deepEqual(entrance.reachable, [map.openingStop]);
    assert.equal(entrance.graph.floors, map.floors);
    assert.equal(entrance.graph.nodes.Hearth.type, map.shrineType);
    assert.deepEqual(entrance.graph.bossIds, map.bossIds);

    const state = leave(win(start, map.openingStop));
    const fork = RoadMap(data, state);

    assert.deepEqual(fork.reachable, map.forks);
    assert.deepEqual(fork.graph.nodes.Gate.next, fork.reachable);
    assert.equal(fork.graph.nodes.Marsh.floor, fork.graph.nodes.Light.floor);
    assert.notEqual(fork.graph.nodes.Marsh.col, fork.graph.nodes.Light.col);

    const camera = { ...map.camera };
    fork.onViewStateChange(camera);

    const restored = RoadMap(data, JSON.parse(JSON.stringify(state)));
    assert.deepEqual(restored.viewState, camera);
    assert.deepEqual(restored.path, [map.openingStop]);
    assert.equal(restored.current, map.openingStop);
});

test(fixture.tests.forks, () =>
{
    const { forks } = fixture;
    const growthCard = data.rules.choices[1];
    const firstRefineCard = data.rules.refine[1];
    const secondRefineCard = data.rules.refine[0];

    for (const branch of forks.branches)
    {
        for (const next of forks.elites)
        {
            const start = OpenRoad(data);
            assert.deepEqual(AvailableStops(data, start), [forks.openingStop]);
            assert.equal(enter(start, forks.bossStop), start);

            const gate = win(start, forks.openingStop);
            assert.deepEqual(gate.pending, forks.openingPending);
            assert.equal(
                SettleRoad(
                    data,
                    gate,
                    forks.openingStop,
                    forks.openingFoes,
                    1,
                ),
                gate,
            );

            const first = win(leave(gate), branch);
            assert.equal(leave(first), first);

            const grown = RoadDecision(
                data,
                first,
                actions.level,
                growthCard,
            );
            assert.equal(grown.rank, 1);

            const rest = enter(leave(grown), forks.restStop);
            const upgraded = RoadDecision(
                data,
                rest,
                actions.refine,
                firstRefineCard,
            );
            assert.equal(upgraded.coins, rest.coins - data.rules.shopCost);
            assert.equal(
                RoadDecision(
                    data,
                    upgraded,
                    actions.refine,
                    secondRefineCard,
                ),
                upgraded,
            );

            const elite = win(leave(upgraded), next);
            const boss = win(leave(elite), forks.bossStop);
            assert.equal(boss.pending.gear, forks.bossGear);
            assert.equal(boss.receipts.length, forks.receiptCount);
            assert.equal(boss.path.length, forks.pathLength);
        }
    }
});

test(fixture.tests.optionalAndGear, () =>
{
    const { optionalAndGear } = fixture;
    const earned = win(
        leave(win(OpenRoad(data), optionalAndGear.openingStop)),
        optionalAndGear.marshStop,
    );
    const saved = JSON.parse(JSON.stringify(earned));

    assert.deepEqual(saved.reserve, [optionalAndGear.reserveCard]);
    assert.equal(saved.extra.length, 0);
    assert.equal(saved.pending.source, optionalAndGear.lootSource);

    const moved = RoadDecision(
        data,
        saved,
        actions.take,
        optionalAndGear.reserveCard,
    );
    assert.equal(
        RoadDecision(
            data,
            moved,
            actions.take,
            optionalAndGear.reserveCard,
        ),
        moved,
    );
    assert.deepEqual(moved.extra, [optionalAndGear.reserveCard]);

    const worn = RoadDecision(
        data,
        moved,
        actions.wear,
        optionalAndGear.wornGear,
    );
    assert.equal(worn.worn, optionalAndGear.wornGear);
    assert.equal(
        RoadDecision(
            data,
            worn,
            actions.wear,
            null,
        ).worn,
        null,
    );
    assert.equal(
        RoadDecision(
            data,
            worn,
            actions.wear,
            optionalAndGear.bossGear,
        ),
        worn,
    );
    assert.deepEqual(
        data.gear.map(piece => Object.keys(piece.bonus).length),
        optionalAndGear.gearBonusCounts,
    );
});

test(fixture.tests.lootOdds, () =>
{
    const { lootOdds } = fixture;

    for (const id of lootOdds.stops)
    {
        const room = node(id);
        const odds = data.tiers[room.tier];
        let cards = 0;
        let gear = 0;
        let both = 0;

        for (let seedIndex = 0; seedIndex < lootOdds.seedCount; seedIndex++)
        {
            const state = OpenRoad(data, seedToString(sweepSeed(seedIndex)));
            const row = RoadLoot(
                data,
                state,
                room,
                room.foes,
            );
            if (row.card)
            {
                cards++;
            }
            if (row.gear)
            {
                gear++;
            }
            if (row.card && row.gear)
            {
                both++;
            }
            if (seedIndex >= lootOdds.detailSeedLimit)
            {
                continue;
            }

            const first = room.foes[0];
            const solo = RoadLoot(
                data,
                state,
                room,
                [first],
            );
            const many = RoadLoot(
                data,
                state,
                room,
                [
                    first,
                    first,
                    lootOdds.summonId,
                ],
            );
            assert.deepEqual(solo, many);
            if (solo.source)
            {
                assert.equal(solo.source, first);
            }
            assert.equal(Boolean(solo.card), Boolean(row.card));
            assert.equal(solo.gear, row.gear);

            const off = RoadLoot(
                data,
                state,
                room,
                room.foes,
                {
                    gear: false,
                    cards: false,
                },
            );
            assert.equal(off.gear, undefined);
            assert.equal(off.card, undefined);
        }

        console.log(
            room.tier,
            {
                cards,
                gear,
                both,
            },
        );
        assert.ok(Math.abs(cards / lootOdds.percentDivisor - odds.card) < lootOdds.oddsTolerance);
        assert.ok(Math.abs(gear / lootOdds.percentDivisor - odds.gear) < lootOdds.oddsTolerance);
    }
});

test(fixture.tests.pilotArt, () =>
{
    const { pilotArt } = fixture;
    const art = ArtForRoad(data);
    const codes = new Set();

    for (const card of data.cards)
    {
        const entry = art(card).componentArt;
        assert.equal(
            art({
                ...card,
                upgraded: true,
            }).componentArt,
            entry,
        );
        assert.ok(entry.sprites.length >= pilotArt.minSprites);
        codes.add(entry.code);
    }

    assert.equal(codes.size, pilotArt.recipeCount);
    assert.equal(art(pilotArt.unrelatedCard), null);

    const powers = data.cards.filter(def => def.tags?.includes(pilotArt.powerTag));
    assert.equal(powers.length, pilotArt.powerCount);
    for (const def of powers)
    {
        assert.equal(def.type, pilotArt.powerType);
        assert.equal(def.powerDuration, pilotArt.powerDuration);
        assert.equal(def.triggers[0].limitPerTurn, 1);
    }

    assert.equal(Object.keys(data.art.catalog).length, pilotArt.catalogCount);
    for (const row of Object.values(data.art.catalog))
    {
        const bytes = readFileSync(row.path);
        assert.equal(
            bytes.toString(
                pilotArt.pngEncoding,
                1,
                pilotArt.pngSignatureEnd,
            ),
            pilotArt.pngSignature,
        );
        assert.equal(bytes[pilotArt.pngColorTypeOffset], pilotArt.pngRgbaColorType);
        assert.ok(
            bytes.readUInt32BE(pilotArt.pngWidthOffset) >= pilotArt.minArtSize
                && bytes.readUInt32BE(pilotArt.pngHeightOffset) >= pilotArt.minArtSize,
        );
    }
});
