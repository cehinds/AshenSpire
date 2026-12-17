// An enemy's move joins its chain log once its effects have finished, so a player reaction offer
// that pauses the move does not make it its own previous play.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import fixture from './fixtures/enemy-chain-reaction.json' with { type: 'json' };

const FIRST = 0;
const STEP = 1;

function startFight(withReactionCard)
{
    const enemies = contentBundle.enemies.map(enemy => (
        enemy.id === fixture.enemyBaseId
            ? {
                ...enemy,
                firstMove: fixture.moveId,
                moves: { [fixture.moveId]: structuredClone(fixture.move) },
            }
            : enemy
    ));
    const base = createRegistries({
        ...contentBundle,
        enemies,
    });
    const source = contentBundle.cards.find(card => card.type === fixture.baseCardType);
    const sourceCard = base.cards.get(source.id);
    const card = {
        ...sourceCard,
        id: fixture.cardId,
        cost: FIRST,
        staminaCost: FIRST,
        manaCost: FIRST,
        costRule: 'fixed',
        tags: [
            ...(sourceCard.tags || []),
            ...(withReactionCard ? [fixture.reactionTag] : []),
        ],
    };
    const registries = {
        ...base,
        cards: {
            ...base.cards,
            get: id => (id === fixture.cardId ? card : base.cards.get(id)),
            has: id => id === fixture.cardId || base.cards.has(id),
        },
    };
    return createCombat({
        registries,
        rng: createRng(fixture.seed),
        combatExpansionVersion: fixture.expansionVersion,
        reactionRulesVersion: fixture.reactionRulesVersion,
        enemyIds: [fixture.enemyBaseId],
        player: {
            ...fixture.player,
            deck: [
                {
                    cardId: fixture.cardId,
                    instanceId: fixture.instanceId,
                    upgraded: false,
                },
            ],
        },
    });
}

function decline(combat)
{
    dispatch(combat, {
        type: fixture.commands.answer,
        offerId: combat.pendingReaction.id,
        optionId: null,
    });
}

test('with reactions on, the first slash does not chain with itself', () =>
{
    const combat = startFight(true);
    const [enemy] = combat.enemies;
    dispatch(combat, { type: fixture.commands.endTurn });
    const blocks = [];
    while (combat.pendingReaction)
    {
        decline(combat);
        blocks.push(enemy.block ?? FIRST);
    }
    assert.equal(blocks.length, fixture.slashes);
    assert.equal(blocks[FIRST], fixture.firstSlashBlock);
    assert.equal(blocks[blocks.length - STEP], fixture.chainBlock);
});

test('with reactions off, only the second slash chains (control)', () =>
{
    const combat = startFight(false);
    dispatch(combat, { type: fixture.commands.endTurn });
    assert.equal(combat.enemies[FIRST].block, fixture.chainBlock);
});

test('a snapshot taken at the first offer resumes to the same Block', () =>
{
    const combat = startFight(true);
    dispatch(combat, { type: fixture.commands.endTurn });
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(fixture.seed, combat.rng.getCounters()),
        snapshot: serializeCombatSnapshot(combat),
    });
    while (restored.pendingReaction)
    {
        decline(restored);
    }
    assert.equal(restored.enemies[FIRST].block, fixture.chainBlock);
});
