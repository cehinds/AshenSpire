import test from 'node:test';
import { statureFor } from '../src/ui/components/stature.js';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { rogueTrail as road } from '../src/content/generated/rogueTrail.js';
import { applyGameProfileToContent, resolveGameProfile, bindGameProfileRegistries, gameContent } from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState, syncZones, validateRunShape, serializeRun, deserializeRun } from '../src/model/state.js';
import { StartMarch, MarchRun } from '../src/model/marches.js';
import { MarchRegistry, MarchEncounter, MarchFight } from '../src/model/marchRegistry.js';
import { MarchOffer, MarchXp } from '../src/model/marchRewards.js';
import { claimGameProfileReward, gameProfileRewardPools } from '../src/model/gameProfileRewards.js';
import { GearPieceMods } from '../src/model/gearEffects.js';
import { ArtForRoad } from '../src/dev/trail/art.js';

const profile = resolveGameProfile('core');
const base = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);
const make = (classId = 'reaver') => createRunState({ seed: 1, classId, registries: base, ignoreClassLocks: true });
const win = { chance: () => true, pick: (_, rows) => rows[0] };
const defeated = enemyId => ({ enemyId, hp: 0 });

test('Unversioned saves keep their original card pool, offers and encounter data', () => {
    const run = make();
    run.gameProfilePendingReward = { offerId: 'old', source: 'combat' };
    const copy = deserializeRun(serializeRun(run, { inline: true }));
    assert.equal(MarchRun(copy), false);
    assert.equal(MarchRegistry(base, copy), base);
    assert.deepEqual(copy.gameProfilePendingReward, run.gameProfilePendingReward);
    assert.deepEqual(gameContent(copy, 'cards'), copy.gameProfile.content.cards);
});

for (const [hero, gift] of Object.entries(road.campaign.deckPower)) {
    test(hero + ' has a single starter Power and a usable drop from every foe', () => {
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
        for (const enemy of reg.enemies.all()) {
            const cards = road.enemyDrops[enemy.id];
            assert.ok(cards?.some(id => eligible.includes(id)), enemy.id);
        }
    });
}

test('A double drop survives save and reload after the first pick without rerolling', () => {
    const run = make();
    StartMarch(run, base);
    syncZones(run);
    const reg = MarchRegistry(base, run);
    const enc = MarchEncounter(reg, run, 'bossBellKeeper');
    const offer = MarchOffer(reg, run, win, enc, enc.enemies.map(defeated));
    assert.equal(offer.sourceEnemy, enc.enemies[0]);
    assert.equal(offer.takeCount, 2);
    claimGameProfileReward(reg, run, offer.id, 0);
    const copy = deserializeRun(serializeRun(run, { inline: true }));
    assert.ok(MarchRun(copy));
    const resumed = MarchOffer(reg, copy, {}, enc, []);
    assert.deepEqual(resumed.taken, [0]);
    assert.deepEqual(resumed.options, offer.options);
    claimGameProfileReward(reg, copy, offer.id, 1);
    assert.ok(copy.sideboard.some(row => row.cardId === offer.options[1].id));
    assert.deepEqual(validateRunShape(copy, reg), []);
});

test('No draft on a miss, escaped or summoned enemies do not award cards', () => {
    const run = make();
    StartMarch(run, base);
    const reg = MarchRegistry(base, run);
    const enc = MarchEncounter(reg, run, 'bossBellKeeper');
    const miss = MarchOffer(reg, run, { chance: () => false }, enc, enc.enemies.map(defeated));
    assert.deepEqual(miss.options, []);
    assert.equal(miss.fallback, 0);
    run.mapNodeId = 'second';
    const offer = MarchOffer(reg, run, win, enc, enc.enemies.map((id, i) =>
        ({ ...defeated(id), escaped: i === 0, summoned: i === 1 })));
    assert.equal(offer.sourceEnemy, undefined);
    assert.equal(offer.fallback, road.rules.fallback);
    assert.deepEqual(['normal','elite','boss'].map(pool => MarchXp(reg, pool, 1)), [100,160,220]);
    assert.equal(MarchXp(reg, 'boss', 400), 400);
});

test('Every campaign enemy keeps its original combat stature, including the Grave Wisp', () => {
    const run = make();
    StartMarch(run, base);
    const reg = MarchRegistry(base, run);
    assert.equal(statureFor(reg, 'graveWisp'), 'normal');
    for (const enemy of reg.enemies.all()) {
        assert.equal(statureFor(reg, enemy.id), statureFor(base, enemy.id), enemy.id);
    }
});

test('All three encounter variants are scoped to their rooms, and gear budgets include type bonuses', () => {
    const run = make();
    StartMarch(run, base);
    const reg = MarchRegistry(base, run);
    for (const [id, spec] of Object.entries(road.campaign.variants)) {
        const room = MarchEncounter(reg, run, id);
        assert.deepEqual(reg.encounters.get(id).enemies, [spec.actor]);
        assert.deepEqual(room.enemies, [spec.actor, spec.partner]);
        const fight = MarchFight(reg, room);
        for (const key of room.enemies) {
            assert.equal(statureFor(fight, key), statureFor(base, key), key);
        }
        assert.equal(fight.enemies.get(spec.actor).firstMove, spec.opener);
        assert.notEqual(reg.enemies.get(spec.actor).name, fight.enemies.get(spec.actor).name);
    }
    for (const item of [...reg.equipment.armaments, ...reg.equipment.armour]) {
        const mods = GearPieceMods(item).filter(raw => !raw.startsWith('self.twoHanded='));
        assert.equal(mods.length, road.campaign.rarities[item.marchRarity], item.id);
    }
});

test('Every authored addition has a complete, stable illustration', () => {
    const render = ArtForRoad(road, true);
    for (const spec of [...road.cards, ...road.heroCards]) {
        const card = base.cards.get(spec.id);
        const art = render(card);
        assert.ok(art?.componentArt.sprites.every(layer => layer.path), spec.id);
        assert.equal(art, render(card));
    }
});
