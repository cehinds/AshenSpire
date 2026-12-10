// A custom derived stat feeds a modifier target; only the player's fight takes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/derived-stat-live.json' with { type: 'json' };
import { CustomStatFight } from './helpers/custom-stat-fight.mjs';
import { play } from './elementFixture.mjs';
import { ChangeAttribute } from '../src/engine/liveStats.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import { CollectEntityModifiers } from '../src/model/entityModifiers.js';

const feeds = spec.feeds;

function hitOf(playedFight)
{
    const { combat, enemy } = playedFight;
    const played = play(combat, feeds.cardId, enemy.id);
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
