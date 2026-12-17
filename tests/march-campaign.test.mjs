import test from 'node:test';
import assert from 'node:assert/strict';
import { statureFor } from '../src/ui/components/stature.js';
import { contentBundle } from '../src/content/index.js';
import { rogueTrail as road } from '../src/content/generated/rogueTrail.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    gameContent,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import {
    createRunState,
    deserializeRun,
    serializeRun,
    syncZones,
    validateRunShape,
} from '../src/model/state.js';
import { MarchRun, StartMarch } from '../src/model/marches.js';
import { MarchEncounter, MarchFight, MarchRegistry } from '../src/model/marchRegistry.js';
import { MarchOffer, MarchXp } from '../src/model/marchRewards.js';
import { claimGameProfileReward, gameProfileRewardPools } from '../src/model/gameProfileRewards.js';
import { GearPieceMods } from '../src/model/gearEffects.js';
import { ArtForRoad } from '../src/dev/trail/art.js';
import fixture from './fixtures/march-campaign.json' with { type: 'json' };

const profile = resolveGameProfile(fixture.profileId);
const base = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
const make = (classId = fixture.defaultClass) => createRunState(
    {
        seed: 1,
        classId,
        registries: base,
        ignoreClassLocks: true,
    },
);
const win = {
    chance: () => true,
    pick: (_, rows) => rows[0],
};
const defeated = enemyId => ({
    enemyId,
    hp: 0,
});

test(fixture.tests.unversionedSave, () =>
{
    const run = make();
    run.gameProfilePendingReward = { ...fixture.pendingReward };

    const copy = deserializeRun(serializeRun(run, { inline: true }));
    assert.equal(MarchRun(copy), false);
    assert.equal(MarchRegistry(base, copy), base);
    assert.deepEqual(copy.gameProfilePendingReward, run.gameProfilePendingReward);
    assert.deepEqual(gameContent(copy, fixture.cardsKey), copy.gameProfile.content.cards);
});

for (const [hero, gift] of Object.entries(road.campaign.deckPower))
{
    test(hero + fixture.tests.starterPowerSuffix, () =>
    {
        const run = make(hero);
        const deck = structuredClone(run.deck);
        StartMarch(run, base);
        StartMarch(run, base);
        syncZones(run);

        const reg = MarchRegistry(base, run);
        assert.deepEqual(validateRunShape(run, reg), []);
        assert.equal(run.class, hero);
        assert.deepEqual(run.deck, deck);
        assert.equal(run.sideboard.filter(ref => ref.cardId === gift).length, 1);
        assert.ok(reg.cards.get(gift).tags.includes(reg.balance.combatRules.power.tag));

        const eligible = gameProfileRewardPools(reg, run).combatCards;
        for (const enemy of reg.enemies.all())
        {
            const cards = road.enemyDrops[enemy.id];
            assert.ok(cards?.some(id => eligible.includes(id)), enemy.id);
        }
    });
}

test(fixture.tests.doubleDrop, () =>
{
    const run = make();
    StartMarch(run, base);
    syncZones(run);

    const reg = MarchRegistry(base, run);
    const enc = MarchEncounter(reg, run, fixture.bossEncounter);
    const offer = MarchOffer(
        reg,
        run,
        win,
        enc,
        enc.enemies.map(defeated),
    );
    assert.equal(offer.sourceEnemy, enc.enemies[0]);
    assert.equal(offer.takeCount, fixture.doubleTakeCount);

    claimGameProfileReward(
        reg,
        run,
        offer.id,
        0,
    );
    const copy = deserializeRun(serializeRun(run, { inline: true }));
    assert.ok(MarchRun(copy));

    const resumed = MarchOffer(
        reg,
        copy,
        {},
        enc,
        [],
    );
    assert.deepEqual(resumed.taken, [0]);
    assert.deepEqual(resumed.options, offer.options);

    claimGameProfileReward(
        reg,
        copy,
        offer.id,
        1,
    );
    assert.ok(copy.sideboard.some(row => row.cardId === offer.options[1].id));
    assert.deepEqual(validateRunShape(copy, reg), []);
});

test(fixture.tests.missAndExcluded, () =>
{
    const run = make();
    StartMarch(run, base);

    const reg = MarchRegistry(base, run);
    const enc = MarchEncounter(reg, run, fixture.bossEncounter);
    const miss = MarchOffer(
        reg,
        run,
        { chance: () => false },
        enc,
        enc.enemies.map(defeated),
    );
    assert.deepEqual(miss.options, []);
    assert.equal(miss.fallback, 0);

    run.mapNodeId = fixture.secondNodeId;
    const offer = MarchOffer(
        reg,
        run,
        win,
        enc,
        enc.enemies.map((id, index) => ({
            ...defeated(id),
            escaped: index === 0,
            summoned: index === 1,
        })),
    );
    assert.equal(offer.sourceEnemy, undefined);
    assert.equal(offer.fallback, road.rules.fallback);
    assert.deepEqual(
        fixture.xpPools.map(pool => MarchXp(reg, pool, 1)),
        fixture.expectedXp,
    );
    assert.equal(
        MarchXp(
            reg,
            fixture.bossPool,
            fixture.bossHighXp,
        ),
        fixture.bossHighXp,
    );
});

test(fixture.tests.staturePreserved, () =>
{
    const run = make();
    StartMarch(run, base);

    const reg = MarchRegistry(base, run);
    assert.equal(statureFor(reg, fixture.wispId), fixture.normalStature);
    for (const enemy of reg.enemies.all())
    {
        assert.equal(
            statureFor(reg, enemy.id),
            statureFor(base, enemy.id),
            enemy.id,
        );
    }
});

test(fixture.tests.variantsAndGear, () =>
{
    const run = make();
    StartMarch(run, base);

    const reg = MarchRegistry(base, run);
    for (const [id, spec] of Object.entries(road.campaign.variants))
    {
        const room = MarchEncounter(reg, run, id);
        assert.deepEqual(reg.encounters.get(id).enemies, [spec.actor]);
        assert.deepEqual(room.enemies, [spec.actor, spec.partner]);

        const fight = MarchFight(reg, room);
        for (const key of room.enemies)
        {
            assert.equal(
                statureFor(fight, key),
                statureFor(base, key),
                key,
            );
        }
        assert.equal(fight.enemies.get(spec.actor).firstMove, spec.opener);
        assert.notEqual(reg.enemies.get(spec.actor).name, fight.enemies.get(spec.actor).name);
    }

    for (const piece of [...reg.equipment.armaments, ...reg.equipment.armour])
    {
        const mods = GearPieceMods(piece).filter(raw => !raw.startsWith(fixture.twoHandedPrefix));
        assert.equal(mods.length, road.campaign.rarities[piece.marchRarity], piece.id);
    }
});

test(fixture.tests.illustrations, () =>
{
    const render = ArtForRoad(road, true);
    for (const spec of [...road.cards, ...road.heroCards])
    {
        const card = base.cards.get(spec.id);
        const art = render(card);
        assert.ok(art?.componentArt.sprites.every(layer => layer.path), spec.id);
        assert.equal(art, render(card));
    }
});
