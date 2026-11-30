// Owner, 2026-10-31: magic damage hits Poise FIRST (1:1) and then Block; physical hits Block first and then Poise (75/25).
// Preserve this ordering for saved Core fights from before inherent weapon Poise.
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
import { applyReceiptToPreviewTarget } from '../src/engine/combatDamagePreview.js';
import { guardHitFloatParts, outcomeKindForEvent } from '../src/ui/fx.js';

const profile = resolveGameProfile({
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: {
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
    combat.fixCoreRules.poise = { drain: 'prevented' };
    combat.fixCoreRules.ward = { enabled: false };
    delete combat.player.combatStance;
    // The targets here hold no stance (Idle); this suite isolates the Poise/Block order from the Idle stance weakness (theme B, 2026-11-17).
    delete combat.fixCoreRules.stanceBenefits?.neutral?.damageTakenMultiplier;
    return combat;
}
// Owner ruling 2026-11-28: damage is 1:1 (no base-damage scale), so every hit below meets the layers as 10.
const HIT_DAMAGE = 10;
function hit(carrier, { block = 0, poise = 0, barrier = 0, amount = HIT_DAMAGE } = {})
{
    const combat = liveCore(), target = combat.enemies[0];
    Object.assign(target, {
        block,
        barrier,
        persistentWard: null,
        persistentPoise: { value: poise, max: Math.max(20, poise) },
        gameProfilePoise: 0,
        statuses: {},
    });
    delete target.combatStance;
    delete target.weaknesses; // enemy weaknesses (SPEC 5.3) are tested in enemy-weaknesses.test.mjs; this suite isolates the Poise/Block order
    const receipt = profileDamageReceipt(
        combat,
        combat.player,
        target,
        amount,
        { ...carrier, skipRatingBonus: true },
        { roll: 0 },
    );
    return {
        receipt,
        combat,
        target,
        poiseAfter: poise - receipt.poiseMitigated,
        blockAfter: receipt.blockRemaining,
    };
}
const physical = { combatProfile: { camp: 'physical', damageType: 'slashing' } };
// A poison spell: a fire spell ignores some Poise under the element rules (W25; tests/element-fire.test.mjs), which this suite isolates from.
const spell = { combatProfile: { camp: 'spell', damageType: 'poison', magicShare: 1 } };
const arcane = { combatProfile: { camp: 'spell', damageType: 'arcane' }, magicShare: 0.5 };

test('(a) pure spell 10 vs Poise 6, Block 5: Poise 6->0 first, the 4 left meets Block 5->1, HP 0', () =>
{
    const r = hit(spell, { poise: 6, block: 5 });
    assert.equal(r.receipt.magicPoise, 6);
    assert.equal(r.poiseAfter, 0);
    assert.equal(r.blockAfter, 1);
    assert.equal(r.receipt.blocked, 4);
    assert.equal(r.receipt.hpLoss, 0);
    const ids = r.receipt.damageReceipt.hits[0].sources.map(s => s.id);
    assert.ok(
        ids.indexOf('poise-magic') >= 0 && ids.indexOf('poise-magic') < ids.indexOf('block-magic'),
        'receipt shows Poise before Block',
    );
});

test('(b) pure spell 10 vs Poise 2, Block 5: Poise 2->0, Block 5->0, HP 3', () =>
{
    const r = hit(spell, { poise: 2, block: 5 });
    assert.equal(r.receipt.magicPoise, 2);
    assert.equal(r.poiseAfter, 0);
    assert.equal(r.blockAfter, 0);
    assert.equal(r.receipt.hpLoss, 3);
});

test('(c) physical 10 vs Poise 6, Block 5: Block 5->0 first, then the 5 meets Poise (HP floor(0.75x5)=3, Poise 6->4)', () =>
{
    const r = hit(physical, { poise: 6, block: 5 });
    assert.equal(r.receipt.magicPoise, 0);
    assert.equal(r.blockAfter, 0);
    assert.equal(r.receipt.hpLoss, 3);
    assert.equal(r.poiseAfter, 4);
});

test('a spell costs more Poise than the same physical hit', () =>
{
    assert.ok(
        hit(spell, { poise: 20 }).receipt.poiseMitigated
            > hit(physical, { poise: 20 }).receipt.poiseMitigated,
    );
    assert.equal(
        hit(spell, { poise: 20 }).receipt.poiseMitigated,
        10,
        'full amount as Poise damage',
    );
    assert.equal(hit(spell, { poise: 20 }).receipt.hpLoss, 0);
});

test('(d) mixed arcane 10 (5 physical, 5 magic) vs Poise 6, Block 5: physical through Block, magic through the Poise left', () =>
{
    const r = hit(arcane, { poise: 6, block: 5 });
    assert.equal(r.receipt.damageReceipt.hits[0].physical, 5);
    assert.equal(r.receipt.damageReceipt.hits[0].magical, 5);
    // physical 5: Block 5->0; magic 5: Poise 6->1 first, then nothing left for Block. HP 0.
    assert.equal(r.receipt.magicPoise, 5);
    assert.equal(r.blockAfter, 0);
    assert.equal(r.poiseAfter, 1);
    assert.equal(r.receipt.hpLoss, 0);
    const b = hit(arcane, { poise: 6, block: 2 });
    // physical 5: Block 2 soaks 2, 3 meets Poise (HP 3->floor(2.25)=2, Poise 6->5); magic 5: Poise 5->0 first, remaining 0.
    assert.equal(b.receipt.blockRemaining, 0);
    assert.equal(b.poiseAfter, 0);
});

test('the numeric Barrier pool is gone: the magic left after Poise and Block meets HP; the preview mirror equals the live apply', () =>
{
    const r = hit(spell, { poise: 3, block: 2 });
    assert.equal(r.receipt.magicPoise, 3);
    assert.equal(r.receipt.blocked, 2);
    assert.equal(r.receipt.barrierMitigated, 0);
    assert.equal(r.receipt.hpLoss, 5);
    const defender = { block: 2, persistentPoise: { value: 3, max: 20 } };
    applyReceiptToPreviewTarget(r.combat, defender, r.receipt);
    assert.deepEqual([defender.block, defender.persistentPoise.value], [0, 0]);
});

test('the float splits magic Poise from absorbed Poise', () =>
{
    const parts = guardHitFloatParts({ amount: 10, poiseAbsorbed: 6, magicPoise: 6, blocked: 4 });
    assert.equal(parts.magicPoise.text, 'Poise 6', 'the receipt keeps the magic share');
    // Owner, 2026-11-14: the screen floats ONE yellow number for all the Poise the hit removed.
    assert.equal(parts.poise.text, '6');
    assert.equal(parts.poise.cls, 'poise small hitpart');
});

test('a pierce hit spends the same Block as the same mixed hit without pierce (arcane 10, Block 10, Poise 5)', () =>
{
    const plain = hit(arcane, { poise: 5, block: 10 });
    const pierced = hit({ ...arcane, tags: ['pierce'] }, { poise: 5, block: 10 });
    assert.ok(pierced.receipt.pierceBypassed > 0, 'fixture: the hit pierces');
    assert.equal(plain.blockAfter, 5);
    assert.equal(
        pierced.blockAfter,
        plain.blockAfter,
        'Block remaining is identical with and without pierce',
    );
    assert.ok(pierced.receipt.hpLoss >= plain.receipt.hpLoss, 'pierce never costs less HP');
});

test('the log reports the whole hit when a spell is absorbed by Poise (10 -> "for 10", fully absorbed too)', async () =>
{
    const { combatLogEntries } = await import('../src/model/combatLog.js');
    const text = event =>
        JSON.stringify(
            combatLogEntries([{ type: 'damageDealt', sourceId: 'p', targetId: 'e', ...event }], {
                registries: reg,
            }),
        );
    const partly = hit(spell, { poise: 6, block: 5 });
    const ev = r => ({
        amount: r.receipt.amount,
        blocked: r.receipt.blocked,
        hpLoss: r.receipt.hpLoss,
        poiseAbsorbed: r.receipt.poiseMitigated,
        magicPoise: r.receipt.magicPoise,
        poiseRemaining: r.poiseAfter,
        blockRemaining: r.blockAfter,
    });
    assert.match(text(ev(partly)), /for 10/);
    const full = hit(spell, { poise: 20 });
    assert.match(text(ev(full)), /for 10/);
});

test('the Poise tooltip composes the locked physical text with the spell sentence under Core with Ward off', async () =>
{
    const { poiseHelpText } = await import('../src/ui/poiseHelp.js');
    const { fixCoreProtectionDescription } = await import('../src/model/fixCoreMechanics.js');
    const combat = liveCore(), enemy = combat.enemies[0];
    enemy.persistentPoise = { value: 5, max: 10 };
    const text = poiseHelpText(combat, enemy);
    assert.ok(
        text.startsWith(fixCoreProtectionDescription(combat, enemy, 'poise')),
        'keeps the physical description',
    );
    assert.match(text, /Spells spend Poise one for one before Block\./);
});

test('a spell Poise absorbed with the rest blocked keeps the BLOCKED word (screen reader) and floats the Block and Poise numbers', () =>
{
    const event = { type: 'damageDealt', amount: 4, blocked: 4, poiseAbsorbed: 6, magicPoise: 6 };
    assert.equal(outcomeKindForEvent(event), 'blocked');
    assert.equal(guardHitFloatParts(event).magicPoise.text, 'Poise 6');
    assert.equal(guardHitFloatParts(event).poise.text, '6');
    assert.equal(guardHitFloatParts(event).guard.text, '4');
});

// The floater is the HP lost (owner, 2026-11-14); the combat log's "for N" still names the whole hit as it met the layers.
test('the damage floater floats the HP lost; the combat log names the whole hit (engine-shaped events)', async () =>
{
    const { combatLogEntries, hitAsLayered } = await import('../src/model/combatLog.js');
    const ev = r => ({
        type: 'damageDealt',
        sourceId: 'p',
        targetId: 'e',
        amount: r.receipt.amount,
        blocked: r.receipt.blocked,
        hpLoss: r.receipt.hpLoss,
        poiseAbsorbed: r.receipt.poiseMitigated,
        magicPoise: r.receipt.magicPoise,
        wardAbsorbed: r.receipt.wardMitigated,
        barrierAbsorbed: r.receipt.barrierMitigated,
        ...(r.receipt.pierceBypassed
            ? { pierced: r.receipt.pierceBypassed, piercePoise: r.receipt.piercePoise }
            : {}),
    });
    const logFor = event => JSON.stringify(combatLogEntries([event], { registries: reg }));
    for (const [name, carrier] of [['spell', spell], ['physical', physical]])
    {
        const event = ev(hit(carrier, { poise: 6, block: 5 }));
        const parts = guardHitFloatParts(event);
        // The number floated is the HP the hit cost; a hit that cost none floats no number and shows the fully-absorbed word.
        if (event.hpLoss > 0)
        {
            assert.equal(
                parts.damage.text,
                `-${event.hpLoss}`,
                `${name}: 10 into Poise 6 / Block 5 floats its HP loss`,
            );
        }
        else
        {
            assert.equal(parts.damage, null, name);
            assert.equal(outcomeKindForEvent(event), 'blocked', name);
        }
        assert.equal(hitAsLayered(event), 10);
        assert.match(logFor(event), /for 10/, `${name}: the combat log says the same number`);
    }
    const pierced = ev(hit({ ...arcane, tags: ['pierce'] }, { poise: 20, block: 100 }));
    assert.ok(
        pierced.pierced > 0 && pierced.hpLoss === 0,
        'fixture: a pierced hit that cost no HP',
    );
    assert.equal(
        guardHitFloatParts(pierced).fullHit.text,
        String(hitAsLayered(pierced)),
        'a pierced zero-HP hit still has its full number',
    );
});
