// A custom derived stat feeds a modifier target; only the player's fight takes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/derived-stat-live.json' with { type: 'json' };
import { CustomStatFight, CustomStatRegistries } from './helpers/custom-stat-fight.mjs';
import { createRunState } from '../src/model/state.js';
import { createRunCombat, runCombatEnd } from '../src/engine/runCombat.js';
import { play } from './elementFixture.mjs';
import { ChangeAttribute, RestoreLiveStats } from '../src/engine/liveStats.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import { CollectEntityModifiers } from '../src/model/entityModifiers.js';

const feeds = spec.feeds;

// A plain single-hit attack, found in the pack so no card id is named here.
function plainAttackId(registries)
{
    const pick = feeds.cardPick;
    const isPlain = card => card.type === pick.type
        && card.effects?.length === pick.effectCount
        && card.effects[0].op === pick.op
        && card.effects[0].target === pick.target
        && typeof card.effects[0].amount === pick.amountType;
    return registries.cards.all().find(isPlain).id;
}

function hitOf(playedFight)
{
    const { combat, enemy } = playedFight;
    const played = play(combat, plainAttackId(combat.registries), enemy.id);
    return {
        face: played.row.value,
        lost: played.lost[enemy.id],
    };
}

test(feeds.names.strikeBonus, () =>
{
    const plain = hitOf(CustomStatFight(spec));
    const fed = hitOf(CustomStatFight(spec, feeds.row));
    assert.equal(fed.lost, plain.lost + feeds.bonus);
    assert.equal(fed.face, fed.lost);
});

test(feeds.names.ownerOnly, () =>
{
    const { combat, player, enemy } = CustomStatFight(spec, feeds.row);
    const isFed = rule => rule.target === feeds.row.feeds.target;
    assert.equal(CollectEntityModifiers(combat, player).filter(isFed).length, 1);
    assert.equal(CollectEntityModifiers(combat, enemy).filter(isFed).length, 0);
    const bare = CustomStatFight(spec);
    assert.equal(CollectEntityModifiers(bare.combat, bare.player).filter(isFed).length, 0);
});

test(feeds.names.disabledNoFeed, () =>
{
    const { combat, player } = CustomStatFight(spec, {
        ...feeds.row,
        enabled: false,
    });
    const isFed = rule => rule.target === feeds.row.feeds.target;
    assert.equal(CollectEntityModifiers(combat, player).filter(isFed).length, 0);
});

function boostedMaxHp(extraRow)
{
    const fought = CustomStatFight(spec, extraRow);
    ChangeAttribute(fought.combat, fought.player, spec.boostAttribute, spec.boostAmount);
    return fought;
}

test(feeds.names.poolLive, () =>
{
    const before = CustomStatFight(spec, feeds.poolRow).player.maxHp;
    const fed = boostedMaxHp(feeds.poolRow);
    assert.equal(fed.player.maxHp, before + spec.boostAmount);
    const restored = restoreCombatSnapshot({
        registries: fed.combat.registries,
        rng: createRng(spec.restoreSeed),
        snapshot: serializeCombatSnapshot(fed.combat),
    });
    assert.equal(restored.player.maxHp, fed.player.maxHp);
});

test(feeds.names.poolRepeat, () =>
{
    const fought = CustomStatFight(spec, feeds.poolRow);
    const { combat, player } = fought;
    const start = player.maxHp;
    player.hp = player.maxHp - feeds.poolDamage;
    ChangeAttribute(combat, player, spec.boostAttribute, spec.boostAmount);
    assert.equal(player.maxHp, start + spec.boostAmount);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(spec.restoreSeed),
        snapshot: serializeCombatSnapshot(combat),
    });
    ChangeAttribute(restored, restored.player, spec.boostAttribute, spec.boostAmount);
    assert.equal(restored.player.maxHp, start + spec.boostAmount * feeds.boostRounds);
    ChangeAttribute(combat, player, spec.boostAttribute, spec.boostAmount);
    assert.equal(player.maxHp, start + spec.boostAmount * feeds.boostRounds);
    assert.equal(player.hp, restored.player.hp);
    assert.equal(player.hp, start - feeds.poolDamage + spec.boostAmount * feeds.boostRounds);
    RestoreLiveStats(combat);
    assert.equal(player.maxHp, start);
    assert.equal(player.hp, start - feeds.poolDamage);
});

test(feeds.names.poolPersist, () =>
{
    const registries = CustomStatRegistries(spec, feeds.poolRow);
    const run = createRunState({
        registries,
        classId: spec.classId,
        seed: spec.seed,
    });
    const runMax = run.maxHp;
    for (let fightNumber = 0; fightNumber < feeds.fights; fightNumber += 1)
    {
        const combat = createRunCombat({
            registries,
            run,
            rng: createRng(spec.seed + fightNumber),
            enemyIds: [feeds.enemyId],
        });
        assert.equal(combat.player.maxHp, runMax + combat.player.derivedStats[spec.customId]);
        combat.player.hp = combat.player.maxHp;
        runCombatEnd(run, combat);
        assert.equal(run.maxHp, runMax);
        assert.equal(run.hp, runMax);
    }
});
