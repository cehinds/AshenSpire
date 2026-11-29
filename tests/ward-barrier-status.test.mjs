// Owner, 2026-11-01 (SPEC 4.1a): Ward and Barrier are stacked statuses.
// Ward is a health buffer: a warded hit meets Block, then Ward HP, then Poise and HP.
// One Ward stack decays at the holder's turn start.
// Barrier: each stack is +5 maximum and current Poise; one stack decays per turn, taking its +5 maximum with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { profileDamageReceipt } from '../src/engine/gameProfileCombat.js';
import * as S from '../src/engine/statuses.js';
import * as A from '../src/engine/actions.js';
import { POISE_ON_MODULES } from './helpers/poise-on.mjs';

const profile = resolveGameProfile({
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: {
        ...POISE_ON_MODULES,
        effects: {
            physicalDamageMultiplier: 1,
            playerDamageMultiplier: 1,
            enemyDamageMultiplier: 1,
            blockGainMultiplier: 1,
        },
    },
});
const reg = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
function liveCore()
{
    const run = createRunState({
        registries: reg,
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries: reg,
        run,
        rng: createRng(511),
        enemyIds: ['wanderingSoldier'],
    });
    delete combat.player.combatStance;
    // The targets here hold no stance (Idle); this suite isolates the Poise/Block order from the Idle stance weakness (theme B, 2026-11-17).
    delete combat.fixCoreRules.stanceBenefits?.neutral?.damageTakenMultiplier;
    return combat;
}
const physical = { combatProfile: { camp: 'physical', damageType: 'slashing' } };

test("Ward decays by 1 at the start of its holder's turn, on the shared status hook", () =>
{
    const combat = liveCore(), e = combat.enemies[0];
    S.applyStatus(combat, e, 'ward', 3, combat.player);
    assert.equal(S.getStacks(e, 'ward'), 3);
    S.decayAtTurnStart(combat, e);
    assert.equal(S.getStacks(e, 'ward'), 2);
    e.fixCoreDecayRound = null;
    combat.turn += 1;
    S.decayAtTurnStart(combat, e);
    S.decayAtTurnStart(combat, e);
    assert.equal(S.getStacks(e, 'ward'), 1, 'one decay per holder turn');
});

test('Barrier: each stack is +5 maximum and +5 current Poise', () =>
{
    const combat = liveCore(), e = combat.enemies[0];
    const { max, value } = e.persistentPoise;
    S.applyStatus(combat, e, 'barrier', 2, combat.player);
    assert.equal(e.persistentPoise.max, max + 10);
    assert.equal(e.persistentPoise.value, value + 10);
});

test('Barrier: a stack lost takes its +5 maximum and current Poise clamps to the new maximum', () =>
{
    const combat = liveCore(), e = combat.enemies[0];
    const { max } = e.persistentPoise;
    S.applyStatus(combat, e, 'barrier', 2, combat.player);
    S.decayAtTurnStart(combat, e);
    assert.equal(S.getStacks(e, 'barrier'), 1);
    assert.equal(e.persistentPoise.max, max + 5);
    assert.equal(e.persistentPoise.value, max + 5, 'full Poise clamps down with the maximum');
    e.fixCoreDecayRound = null;
    combat.turn += 1;
    S.decayAtTurnStart(combat, e);
    assert.equal(S.getStacks(e, 'barrier'), 0);
    assert.equal(e.persistentPoise.max, max);
    assert.equal(e.persistentPoise.value, max);
    assert.equal(e.persistentPoise.barrierBonus, undefined);
});

test('Barrier keeps damaged Poise below the maximum when a stack decays', () =>
{
    const combat = liveCore(), e = combat.enemies[0];
    const { max } = e.persistentPoise;
    S.applyStatus(combat, e, 'barrier', 1, combat.player);
    e.persistentPoise.value = 3;
    S.decayAtTurnStart(combat, e);
    assert.equal(e.persistentPoise.max, max);
    assert.equal(e.persistentPoise.value, 3);
});

test('Mote Shield gains Block, Poise (Barrier stacks) and Ward, and says so', () =>
{
    const def = reg.cards.get('core.moteShield');
    const ops = def.effects.map(e => `${e.op}:${e.status || ''}:${e.amount ?? e.stacks ?? ''}`);
    assert.ok(ops.includes('applyStatus:barrier:1'), ops.join());
    assert.ok(ops.some(o => o.startsWith('applyStatus:ward:')), ops.join());
    assert.match(def.textTemplate, /\{barrier\} Poise/);
    assert.doesNotMatch(def.textTemplate, /Barrier/);
    assert.match(def.textTemplate, /Ward/);
    const up = def.upgrade.effects.map(e =>
        `${e.op}:${e.status || ''}:${e.amount ?? e.stacks ?? ''}`
    );
    assert.ok(up.includes('applyStatus:barrier:2'));
    assert.ok(up.includes('applyStatus:ward:2'), up.join());
});

test('old saves: a combat snapshot holding the numeric barrier loads and drops it', async () =>
{
    const { serializeCombatSnapshot, restoreCombatSnapshot } = await import(
        '../src/engine/combatSnapshot.js'
    );
    const combat = liveCore();
    combat.player.barrier = 7;
    combat.enemies[0].barrier = 3;
    const saved = JSON.parse(JSON.stringify(serializeCombatSnapshot(combat)));
    const restored = restoreCombatSnapshot({
        registries: reg,
        rng: createRng(combat.rng.seed, combat.rng.getCounters()),
        snapshot: saved,
    });
    assert.equal('barrier' in restored.player, false, 'the old pool is dropped');
    assert.equal('barrier' in restored.enemies[0], false);
    assert.equal(restored.player.hp, combat.player.hp);
});

test('Barrier on an emptied Poise pool clears the empty marker, so the fight still saves (review #2476)', async () =>
{
    const { serializeCombatSnapshot } = await import('../src/engine/combatSnapshot.js');
    const combat = liveCore(), e = combat.enemies[0];
    e.persistentPoise = { ...e.persistentPoise, value: 0, missing: e.persistentPoise.max };
    S.applyStatus(combat, e, 'barrier', 1, combat.player);
    assert.equal(e.persistentPoise.value, 5);
    assert.equal('missing' in e.persistentPoise, false, 'a refilled pool is no longer empty');
    assert.doesNotThrow(() => serializeCombatSnapshot(combat));
});

test('Ward (hpBuffer): live combat order Block > Ward > Poise + Health, log order, snapshot round-trip, and shown = dealt', async () =>
{
    const { combatLogEntries } = await import('../src/model/combatLog.js');
    const { serializeCombatSnapshot, restoreCombatSnapshot } = await import(
        '../src/engine/combatSnapshot.js'
    );
    const combat = liveCore();
    const target = combat.enemies[0];
    Object.assign(target, { block: 3, persistentWard: null, gameProfilePoise: 0 });
    target.hp = target.maxHp = 100;
    target.combatStance = { maneuver: 'counter', camp: 'physical' };
    delete target.weaknesses;
    S.applyStatus(combat, target, 'ward', 1, combat.player); // 5 Ward HP
    assert.equal(target.wardHp, 5);
    target.persistentPoise = { value: 6, max: 6 };
    const quote = profileDamageReceipt(
        combat,
        combat.player,
        target,
        30,
        { ...physical, skipRatingBonus: true },
        { roll: 0 },
    ); // 15 incoming: 3 Block, 5 Ward, 7 overflow
    const start = combat.eventLog.length;
    A.applyAttackDamage(combat, combat.player, target, 30, [], {
        ...physical,
        skipRatingBonus: true,
    });
    const dealt = combat.eventLog.slice(start).find(e =>
        e.type === 'damageDealt' && e.targetId === target.id
    );
    assert.equal(dealt.wardHpBuffer, true);
    assert.equal(dealt.blocked, quote.blocked);
    assert.equal(dealt.wardAbsorbed, quote.wardHpAbsorbed);
    assert.equal(dealt.poiseAbsorbed, quote.poiseMitigated);
    assert.equal(dealt.poiseAbsorbed, 3, 'Counter stance mitigates the Ward overflow');
    assert.equal(100 - target.hp, quote.hpLoss);
    assert.equal(target.wardHp, undefined);
    assert.equal(target.statuses.ward, undefined);
    assert.ok(
        combat.eventLog.slice(start).some(e => e.type === 'wardBroken' && e.targetId === target.id),
    );
    const [line] = combatLogEntries([dealt], {
        enemies: [{ id: target.id, enemyId: target.enemyId }],
    }).map(row => row.text);
    assert.match(line, /Block absorbed 3.*Ward absorbed 5 \(5 → 0\).*Poise absorbed/);

    // Snapshot round-trip preserves partial wardHp.
    const snapCombat = liveCore();
    S.applyStatus(snapCombat, snapCombat.player, 'ward', 2, snapCombat.player);
    snapCombat.player.wardHp = 7;
    snapCombat.player.statuses.ward.stacks = 2;
    const saved = JSON.parse(JSON.stringify(serializeCombatSnapshot(snapCombat)));
    const restored = restoreCombatSnapshot({
        registries: reg,
        rng: createRng(snapCombat.rng.seed, snapCombat.rng.getCounters()),
        snapshot: saved,
    });
    assert.equal(restored.player.wardHp, 7);
});
